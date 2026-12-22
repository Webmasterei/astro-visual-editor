import type { NormalizedOptions } from '../../options.js';
import type {
  EditableFileExtension,
  EditorChange,
  SeoField,
  SeoFieldCapability,
  TextEditorChange,
} from '../../shared/types.js';
import {
  applyAstroSections,
  applyAstroSeo,
  applyAstroText,
  describeAstroSeoCapabilities,
} from './astro.js';
import { applyMarkdocText } from './markdoc.js';
import {
  applyMarkdownSeo,
  applyMarkdownText,
  describeMarkdownSeoCapabilities,
  readMarkdownFieldValue,
} from './markdown.js';
import { validateMarkdownTableCellEdit } from '../markdown-table.js';
import {
  applyJsonSections,
  applyJsonText,
  applyYamlSections,
  applyYamlText,
  readJsonFieldValue,
  readYamlFieldValue,
} from './structured.js';

/** Files whose fields can be read and saved as source values. */
export const SOURCE_VALUE_EXTENSIONS: readonly EditableFileExtension[] = [
  '.md',
  '.mdx',
  '.mdoc',
  '.json',
  '.jsonc',
  '.yaml',
  '.yml',
];

/** The value of one field as written in the file, markup included. */
export function readFieldValueWithAdapter(
  source: string,
  extension: string,
  sourcePath: string,
): string {
  if (extension === '.md' || extension === '.mdx' || extension === '.mdoc')
    return readMarkdownFieldValue(source, sourcePath);
  if (extension === '.json' || extension === '.jsonc')
    return readJsonFieldValue(source, sourcePath);
  if (extension === '.yaml' || extension === '.yml') return readYamlFieldValue(source, sourcePath);
  throw new Error(`Source values are not supported for ${extension} files.`);
}

/**
 * A source value replaces a whole field, so it needs the option, a structured
 * field path and a file format with fields. The server refuses it otherwise,
 * whatever the client sent.
 */
function validateSourceValueChange(
  change: TextEditorChange,
  extension: string,
  options: NormalizedOptions,
): void {
  if (!options.allowSourceValueEditing) {
    throw new Error('Source value edits are not enabled (allowSourceValueEditing).');
  }
  if (!change.sourcePath || change.sourcePath.startsWith('markdown:body:')) {
    throw new Error(
      `Source value edits need a structured data-astro-edit-path (${change.filePath}).`,
    );
  }
  if (!SOURCE_VALUE_EXTENSIONS.includes(extension as EditableFileExtension)) {
    throw new Error(`Source value edits are not supported for ${extension} files.`);
  }
}

export async function describeSeoCapabilitiesWithAdapter(
  source: string,
  extension: string,
  filePath: string,
): Promise<Record<SeoField, SeoFieldCapability>> {
  if (extension === '.astro') return describeAstroSeoCapabilities(source, filePath);
  if (extension === '.md' || extension === '.mdx' || extension === '.mdoc')
    return describeMarkdownSeoCapabilities(source);
  throw new Error(`SEO editing is not supported for ${extension} files.`);
}

export async function applyChangeWithAdapter(
  source: string,
  extension: string,
  change: EditorChange,
  options: NormalizedOptions,
): Promise<string> {
  if (change.kind === 'sections') {
    if (extension === '.astro') return applyAstroSections(source, change, options.sectionTemplates);
    if (extension === '.json' || extension === '.jsonc') return applyJsonSections(source, change);
    if (extension === '.yaml' || extension === '.yml') return applyYamlSections(source, change);
    throw new Error(`Section reordering is not supported for ${extension} files.`);
  }

  if (change.kind === 'seo') {
    // The dialog hides these fields; a request that still changes one is refused.
    for (const field of Object.keys(change.after) as SeoField[]) {
      if (change.after[field] !== change.before[field] && !options.seoFields.includes(field)) {
        throw new Error(`SEO field ${field} is not enabled by the seoFields option.`);
      }
    }
    if (extension === '.astro') return applyAstroSeo(source, change);
    if (extension === '.md' || extension === '.mdx' || extension === '.mdoc')
      return applyMarkdownSeo(source, change);
    throw new Error(`SEO editing is not supported for ${extension} files.`);
  }

  if (change.valueFormat === 'source') validateSourceValueChange(change, extension, options);
  if (extension === '.astro') return applyAstroText(source, change, options.allowUnsafeSourceText);
  if (extension === '.json' || extension === '.jsonc') return applyJsonText(source, change);
  if (extension === '.yaml' || extension === '.yml') return applyYamlText(source, change);
  if (extension === '.mdx' && !change.sourcePath) {
    throw new Error(
      'MDX body edits require a structured data-astro-edit-path; expression-safe body editing is not enabled.',
    );
  }
  if (options.markdownBodyMatch === 'whole' && change.sourcePath?.startsWith('markdown:body:')) {
    validateMarkdownTableCellEdit(source, change);
  }
  if (extension === '.mdoc') return applyMarkdocText(source, change);
  if (extension === '.md' || extension === '.mdx') return applyMarkdownText(source, change);
  throw new Error(`No source adapter is available for ${extension} files.`);
}
