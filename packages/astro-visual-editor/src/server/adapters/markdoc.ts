import type { TextEditorChange } from '../../shared/types.js';
import { findMarkdocMarkupRanges, overlapsMarkdocMarkup } from '../markdoc-body.js';
import { applyMarkdownText, markdownBodyStart } from './markdown.js';

export const MARKDOC_DELIMITER_PATTERN = /\{%|%\}/u;
const BODY_PATH_PREFIX = 'markdown:body:';

/**
 * Refuses a body change that touches Markdoc markup or would create some. The
 * ranges come from the source as it is now, so an earlier change of the same
 * batch is taken into account.
 */
function validateMarkdocBodyChange(source: string, change: TextEditorChange, offset: number): void {
  const bodyStart = markdownBodyStart(source);
  if (offset < bodyStart) {
    throw new Error(
      `The confirmed Markdoc source mapping is stale for ${change.filePath}. Run source discovery again.`,
    );
  }
  const end = offset + change.oldText.length;
  const ranges = findMarkdocMarkupRanges(source.slice(bodyStart));
  if (overlapsMarkdocMarkup(ranges, offset - bodyStart, end - bodyStart)) {
    const line = source.slice(0, offset).split('\n').length;
    throw new Error(
      `The text at ${change.filePath} line ${line} is inside Markdoc markup (a tag, code fence or comment) and cannot be edited here.`,
    );
  }
  // With its neighbours: a "%" typed after an existing "{" opens a tag as well.
  const inContext = `${source.charAt(offset - 1)}${change.newText}${source.charAt(end)}`;
  if (MARKDOC_DELIMITER_PATTERN.test(inContext)) {
    throw new Error(
      `Markdoc tag delimiters ({% and %}) are not allowed in edited text (${change.filePath}).`,
    );
  }
}

/** Frontmatter by field path as in Markdown; body only at a confirmed offset outside Markdoc markup. */
export function applyMarkdocText(source: string, change: TextEditorChange): string {
  if (!change.sourcePath) {
    throw new Error(
      `Markdoc body edits need a confirmed source mapping (${change.filePath}). Run source discovery again.`,
    );
  }
  if (change.sourcePath.startsWith(BODY_PATH_PREFIX)) {
    const offset = Number(change.sourcePath.slice(BODY_PATH_PREFIX.length));
    // An invalid offset is left to the stale check of applyMarkdownText.
    if (Number.isSafeInteger(offset)) validateMarkdocBodyChange(source, change, offset);
  }
  return applyMarkdownText(source, change);
}
