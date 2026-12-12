import { parse, type ParseResult } from '@astrojs/compiler';

/**
 * `@astrojs/compiler` reports `position.*.offset` as UTF-8 byte offsets, while
 * every adapter slices the source as a JavaScript (UTF-16) string. This module
 * converts the offsets once, directly after parsing, so callers can keep using
 * `source.slice(start, end)`.
 */

interface PositionPoint {
  offset?: unknown;
}

interface PositionedNode {
  position?: { start?: PositionPoint; end?: PositionPoint };
  attributes?: unknown;
  children?: unknown;
}

/**
 * Maps every UTF-8 byte offset of `source` to the UTF-16 index of the character
 * containing that byte. The map has `byteLength + 1` entries; the last entry is
 * `source.length`, so an end offset at the very end of the source maps cleanly.
 */
export function utf8ByteToCharMap(source: string): Uint32Array {
  const map = new Uint32Array(Buffer.byteLength(source, 'utf8') + 1);
  let byte = 0;
  let index = 0;
  while (index < source.length) {
    const codePoint = source.codePointAt(index)!;
    const width = utf8Width(codePoint);
    map.fill(index, byte, byte + width);
    byte += width;
    // Code points above U+FFFF occupy two UTF-16 code units (a surrogate pair).
    index += codePoint > 0xffff ? 2 : 1;
  }
  map[byte] = source.length;
  return map;
}

function utf8Width(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

/**
 * Rewrites every `position.start.offset` and `position.end.offset` below `node`
 * (elements, text, expressions, attributes) from UTF-8 bytes to UTF-16 string
 * indices, in place. `line` and `column` stay untouched. Throws when the
 * compiler reports an offset past the end of the source, because slicing with
 * it would silently target the wrong range.
 */
export function normalizeCompilerOffsets<T>(
  node: T,
  source: string,
  map: Uint32Array = utf8ByteToCharMap(source),
): T {
  const seen = new WeakSet<object>();
  const convert = (point: PositionPoint | undefined): void => {
    if (!point || seen.has(point) || typeof point.offset !== 'number') return;
    seen.add(point);
    if (point.offset < 0 || point.offset > map.length - 1) {
      throw new Error(`Compiler offset ${point.offset} is beyond the end of the source.`);
    }
    point.offset = map[point.offset];
  };
  const visit = (current: unknown): void => {
    if (!current || typeof current !== 'object') return;
    const positioned = current as PositionedNode;
    convert(positioned.position?.start);
    convert(positioned.position?.end);
    if (Array.isArray(positioned.attributes)) positioned.attributes.forEach(visit);
    if (Array.isArray(positioned.children)) positioned.children.forEach(visit);
  };
  visit(node);
  return node;
}

/** Parses an Astro source with positions whose offsets index the JavaScript string. */
export async function parseAstroSource(source: string): Promise<ParseResult> {
  const result = await parse(source, { position: true });
  normalizeCompilerOffsets(result.ast, source);
  return result;
}
