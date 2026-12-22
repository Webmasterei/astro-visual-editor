import type { TextEditorChange } from '../shared/types.js';
import { markdownBodyStart } from './adapters/markdown.js';
import { findMarkdocMarkupRanges, maskMarkdocMarkup } from './markdoc-body.js';

/**
 * Pipe tables in a Markdown or Markdoc body: which text is one whole cell, and
 * which new text would break the row it stands in.
 */

const BODY_PATH_PREFIX = 'markdown:body:';
const unescapedPipe = /(?<!\\)\|/u;
const rowStart = /^ {0,3}\|/u;
const delimiterRow = /^[ \t]*\|?(?:[ \t]*:?-+:?[ \t]*\|)+(?:[ \t]*:?-+:?[ \t]*)?$/u;

/** The line that holds `offset`, without its line break. */
function lineAt(body: string, offset: number): { start: number; end: number; text: string } {
  const start = offset === 0 ? 0 : body.lastIndexOf('\n', offset - 1) + 1;
  const newline = body.indexOf('\n', offset);
  const text = body.slice(start, newline === -1 ? body.length : newline).replace(/\r$/u, '');
  return { start, end: start + text.length, text };
}

/** True when the line at `offset` belongs to a block whose second line is a delimiter row. */
function isTableRow(body: string, offset: number): boolean {
  let first = lineAt(body, offset);
  while (first.start > 0) {
    const previous = lineAt(body, first.start - 1);
    if (!previous.text.trim()) break;
    first = previous;
  }
  const newline = body.indexOf('\n', first.end);
  return newline !== -1 && delimiterRow.test(lineAt(body, newline + 1).text);
}

/** True when body[start, end) is one whole cell of a pipe-table row (header or body), between unescaped pipes. */
export function isMarkdownTableCell(body: string, start: number, end: number): boolean {
  const line = lineAt(body, start);
  if (end > line.end || !rowStart.test(line.text) || delimiterRow.test(line.text)) return false;
  if (unescapedPipe.test(body.slice(start, end))) return false;
  if (!/(?<!\\)\|[ \t]*$/u.test(body.slice(line.start, start))) return false;
  if (!/^[ \t]*(?:\||$)/u.test(body.slice(end, line.end))) return false;
  return isTableRow(body, start);
}

/** Throws when a confirmed whole table cell would get a pipe or a line break. */
export function validateMarkdownTableCellEdit(source: string, change: TextEditorChange): void {
  if (!change.sourcePath?.startsWith(BODY_PATH_PREFIX)) return;
  const bodyStart = markdownBodyStart(source);
  const start = Number(change.sourcePath.slice(BODY_PATH_PREFIX.length)) - bodyStart;
  // An invalid offset is left to the stale check of the adapter.
  if (!Number.isSafeInteger(start) || start < 0) return;
  const end = start + change.oldText.length;
  const text = source.slice(bodyStart);
  // Masked as in the search: a tag line directly above a table ends its block.
  const body = change.filePath.toLowerCase().endsWith('.mdoc')
    ? maskMarkdocMarkup(text, findMarkdocMarkupRanges(text))
    : text;
  if (!isMarkdownTableCell(body, start, end)) return;
  if (/[|\r\n]/u.test(change.newText)) {
    throw new Error(
      `A Markdown table cell cannot contain a pipe (|) or a line break (${change.filePath}).`,
    );
  }
  if (change.newText.endsWith('\\') && body[end] === '|') {
    throw new Error(
      `A Markdown table cell cannot end with a backslash directly before its pipe (${change.filePath}).`,
    );
  }
}
