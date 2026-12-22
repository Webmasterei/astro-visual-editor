import { type Document, isScalar, parseDocument } from 'yaml';
import type {
  SeoEditorChange,
  SeoField,
  SeoFieldCapability,
  TextEditorChange,
} from '../../shared/types.js';
import { applyRanges, pathParts, uniqueRange } from './shared.js';
import {
  rewriteYamlDocument,
  tryApplyYamlScalarEdits,
  type YamlScalarEdit,
} from './yaml-source.js';

interface Frontmatter {
  start: number;
  end: number;
  body: string;
}

export function frontmatter(source: string): Frontmatter | undefined {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u);
  if (!match) return undefined;
  const start = source.indexOf(match[1]!);
  return { start, end: start + match[1]!.length, body: match[1]! };
}

/** Offset where the document body starts: after the closing frontmatter fence, or 0 without one. */
export function markdownBodyStart(source: string): number {
  const block = frontmatter(source);
  return block ? source.indexOf('---', block.end) + 3 : 0;
}

function readFrontmatter(source: string): { block: Frontmatter; document: Document } {
  const block = frontmatter(source);
  if (!block) throw new Error('Markdown source has no YAML frontmatter block.');
  const document = parseDocument(block.body, { keepSourceTokens: true });
  if (document.errors.length > 0) {
    throw new Error(`Markdown frontmatter is invalid: ${document.errors[0]!.message}`);
  }
  return { block, document };
}

function replaceFrontmatterBody(source: string, block: Frontmatter, replacement: string): string {
  return applyRanges(source, [
    { start: block.start, end: block.end, replacement, label: 'Markdown frontmatter' },
  ]);
}

/** Rewrites the block; only for changes that have no scalar of their own to replace. */
function updateFrontmatter(source: string, updater: (document: Document) => void): string {
  const { block } = readFrontmatter(source);
  const firstLine = source.slice(0, block.start).split('\n').length;
  return replaceFrontmatterBody(
    source,
    block,
    rewriteYamlDocument(block.body, updater, 'Markdown frontmatter', firstLine),
  );
}

/** Undefined when one of the edits has no existing scalar to replace. */
function replaceFrontmatterScalars(
  source: string,
  edits: readonly YamlScalarEdit[],
): string | undefined {
  const { block } = readFrontmatter(source);
  const replacement = tryApplyYamlScalarEdits(block.body, edits);
  return replacement === undefined ? undefined : replaceFrontmatterBody(source, block, replacement);
}

/**
 * The value of one frontmatter text field as written, markup included. It is
 * the value applyMarkdownText compares against when the field is saved.
 */
export function readMarkdownFieldValue(source: string, sourcePath: string): string {
  if (sourcePath.startsWith('markdown:body:')) {
    throw new Error(`Source values can only be read from frontmatter fields (${sourcePath}).`);
  }
  const path = pathParts(sourcePath.replace(/^frontmatter\./u, ''));
  const node = readFrontmatter(source).document.getIn(path, true);
  if (node === undefined) throw new Error(`Frontmatter field ${sourcePath} was not found.`);
  if (!isScalar(node) || typeof node.value !== 'string') {
    throw new Error(`Frontmatter field ${sourcePath} is not a single text value.`);
  }
  return node.value;
}

export function applyMarkdownText(source: string, change: TextEditorChange): string {
  if (change.sourcePath?.startsWith('markdown:body:')) {
    const offset = Number(change.sourcePath.slice('markdown:body:'.length));
    if (
      !Number.isSafeInteger(offset) ||
      source.slice(offset, offset + change.oldText.length) !== change.oldText
    ) {
      throw new Error(
        `The confirmed Markdown source mapping is stale for ${change.filePath}. Run source discovery again.`,
      );
    }
    return applyRanges(source, [
      {
        start: offset,
        end: offset + change.oldText.length,
        replacement: change.newText,
        label: `${change.filePath} Markdown body`,
      },
    ]);
  }
  if (change.sourcePath) {
    const path = pathParts(change.sourcePath.replace(/^frontmatter\./u, ''));
    const current = readFrontmatter(source).document.getIn(path, true);
    if (String(current ?? '') !== change.oldText) {
      throw new Error(`Frontmatter value changed before commit: ${change.sourcePath}.`);
    }
    return (
      replaceFrontmatterScalars(source, [{ path, value: change.newText }]) ??
      updateFrontmatter(source, (document) => document.setIn(path, change.newText))
    );
  }
  const block = frontmatter(source);
  const bodyStart = block ? source.indexOf('---', block.end) + 3 : 0;
  const body = source.slice(bodyStart);
  const relative = uniqueRange(body, change.oldText, `${change.filePath} Markdown body`);
  relative.start += bodyStart;
  relative.end += bodyStart;
  relative.replacement = change.newText;
  return applyRanges(source, [relative]);
}

const seoPaths: Record<SeoField, Array<string>> = {
  title: ['title'],
  description: ['description'],
  keywords: ['keywords'],
  canonical: ['canonical'],
  ogTitle: ['openGraph', 'title'],
  ogDescription: ['openGraph', 'description'],
  robots: ['robots'],
};

/**
 * Frontmatter keys can always be added, replaced or removed, so every field is
 * editable. The reported values come from the file rather than the rendered
 * page so a layout that decorates the title cannot cause a stale-value refusal.
 */
export function describeMarkdownSeoCapabilities(
  source: string,
): Record<SeoField, SeoFieldCapability> {
  const block = frontmatter(source);
  const document = block ? parseDocument(block.body) : undefined;
  const fields = {} as Record<SeoField, SeoFieldCapability>;
  for (const field of Object.keys(seoPaths) as SeoField[]) {
    const current = document?.errors.length ? undefined : document?.getIn(seoPaths[field], true);
    fields[field] = { editable: true, value: String(current ?? '') };
  }
  return fields;
}

export function applyMarkdownSeo(source: string, change: SeoEditorChange): string {
  const { document } = readFrontmatter(source);
  const edits: YamlScalarEdit[] = [];
  for (const field of Object.keys(change.after) as SeoField[]) {
    if (change.after[field] === change.before[field]) continue;
    const path = seoPaths[field];
    if (String(document.getIn(path, true) ?? '') !== change.before[field]) {
      throw new Error(`SEO frontmatter changed before commit: ${field}.`);
    }
    edits.push({ path, value: change.after[field] });
  }
  // An emptied field is removed, which no scalar replacement can express.
  const removesField = edits.some((edit) => !edit.value);
  const replaced = removesField ? undefined : replaceFrontmatterScalars(source, edits);
  return (
    replaced ??
    updateFrontmatter(source, (target) => {
      for (const { path, value } of edits) {
        if (value) target.setIn(path, value);
        else target.deleteIn(path);
      }
    })
  );
}
