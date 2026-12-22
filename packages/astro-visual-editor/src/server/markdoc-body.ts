/**
 * Finds the parts of a Markdoc document body that are markup instead of prose:
 * tags and annotations (`{% … %}`), code fences and comments. Source discovery
 * never matches a text there, and the Markdoc adapter never writes there.
 * A small scanner instead of a dependency on the Markdoc parser. A code fence
 * inside a block quote or indented by more than three spaces is not recognised
 * as one; its text is treated like any other body text, as in Markdown files.
 */

export type MarkdocMarkupKind = 'tag' | 'fence' | 'comment';

export interface MarkdocMarkupRange {
  readonly start: number;
  readonly end: number;
  readonly kind: MarkdocMarkupKind;
}

const TAG_OPEN = '{%';
const TAG_CLOSE = '%}';
const COMMENT_OPEN = '<!--';
const COMMENT_CLOSE = '-->';
/** CommonMark: at most three spaces, and no backtick in the info line of a backtick fence. */
const fenceOpening = / {0,3}(?:(`{3,})[^`\r\n]*|(~{3,})[^\r\n]*)(?=\r?\n|$)/uy;

/**
 * End of the tag that opens at `start`. Same rule as findTagEnd in
 * @markdoc/markdoc: a closing delimiter inside a "…" string, where a backslash
 * escapes the next character, does not end the tag.
 */
function findTagEnd(body: string, start: number): number {
  let inString = false;
  for (let position = start; position < body.length; position += 1) {
    const char = body[position];
    if (inString) {
      if (char === '\\') position += 1;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (body.startsWith(TAG_CLOSE, position)) return position + TAG_CLOSE.length;
  }
  return body.length;
}

function findCommentEnd(body: string, start: number): number {
  const close = body.indexOf(COMMENT_CLOSE, start + COMMENT_OPEN.length);
  return close === -1 ? body.length : close + COMMENT_CLOSE.length;
}

/** End of the closing fence line without its line break, or the end of the body. */
function findFenceEnd(body: string, openingEnd: number, marker: string): number {
  const closing = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}[ \\t]*$`, 'u');
  let lineStart = body.indexOf('\n', openingEnd) + 1;
  while (lineStart > 0) {
    const newline = body.indexOf('\n', lineStart);
    const lineEnd = newline === -1 ? body.length : newline;
    const line = body.slice(lineStart, lineEnd).replace(/\r$/u, '');
    if (closing.test(line)) return lineStart + line.length;
    lineStart = newline + 1;
  }
  return body.length;
}

/** Sorted, non-overlapping ranges of `body` that Markdoc never renders as prose. */
export function findMarkdocMarkupRanges(body: string): MarkdocMarkupRange[] {
  const ranges: MarkdocMarkupRange[] = [];
  let position = 0;
  while (position < body.length) {
    let end = position;
    let kind: MarkdocMarkupKind = 'tag';
    fenceOpening.lastIndex = position;
    const atLineStart = position === 0 || body[position - 1] === '\n';
    const fence = atLineStart ? fenceOpening.exec(body) : null;
    if (fence) {
      kind = 'fence';
      end = findFenceEnd(body, position + fence[0].length, (fence[1] ?? fence[2])!);
    } else if (body.startsWith(TAG_OPEN, position)) {
      end = findTagEnd(body, position);
    } else if (body.startsWith(COMMENT_OPEN, position)) {
      kind = 'comment';
      end = findCommentEnd(body, position);
    }
    if (end > position) {
      ranges.push({ start: position, end, kind });
      position = end;
    } else position += 1;
  }
  return ranges;
}

/** Same length as `body`; every char in a range except \r and \n becomes a space. */
export function maskMarkdocMarkup(body: string, ranges: readonly MarkdocMarkupRange[]): string {
  let masked = '';
  let cursor = 0;
  for (const { start, end } of ranges) {
    // Without the u flag on purpose: offsets count UTF-16 units, so must the mask.
    masked += body.slice(cursor, start) + body.slice(start, end).replace(/[^\r\n]/g, ' ');
    cursor = end;
  }
  return masked + body.slice(cursor);
}

/** True when [start, end) shares at least one character with a range. */
export function overlapsMarkdocMarkup(
  ranges: readonly MarkdocMarkupRange[],
  start: number,
  end: number,
): boolean {
  return ranges.some((range) => range.start < end && start < range.end);
}
