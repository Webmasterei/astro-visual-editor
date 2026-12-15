import { isDeepStrictEqual } from 'node:util';
import {
  Composer,
  CST,
  type Document,
  isCollection,
  isMap,
  isScalar,
  parseDocument,
  Parser,
  Scalar,
} from 'yaml';

/**
 * Writes values into existing YAML text. Serializing a whole document picks one
 * style for every flow collection, so a one-value edit would reformat lines the
 * user never touched; these functions keep those lines or refuse.
 */

/** One existing scalar value to replace, addressed like Document#getIn. */
export interface YamlScalarEdit {
  path: ReadonlyArray<string | number>;
  value: string;
}

/** Copies along the path only, so a value shared through an alias is not changed too. */
function withValueAt(root: unknown, path: ReadonlyArray<string | number>, value: string): unknown {
  const [key, ...rest] = path;
  if (key === undefined) return value;
  const copy = Array.isArray(root) ? [...root] : { ...(root as Record<string, unknown>) };
  const entries = copy as Record<string | number, unknown>;
  entries[key] = withValueAt(entries[key], rest, value);
  return copy;
}

/** Gives generated text the line ending and the final newline (or none) of the source. */
function matchLineEndings(text: string, source: string): string {
  const crlf = source.includes('\r\n') && !/(?<!\r)\n/u.test(source);
  const normalized = crlf ? text.replace(/\r?\n/gu, '\r\n') : text;
  const trimmed = normalized.replace(/\r?\n$/u, '');
  const finalNewline = /\r?\n$/u.exec(source)?.[0] ?? '';
  return `${trimmed}${finalNewline}`;
}

/** Undefined when a path has no scalar token; `verified` is the read-back result. */
function writeScalarTokens(
  source: string,
  edits: readonly YamlScalarEdit[],
  type: Scalar.Type | undefined,
): { text: string; verified: boolean } | undefined {
  const tokens = [...new Parser().parse(source)];
  const stringify = (): string => tokens.map((token) => CST.stringify(token)).join('');
  if (stringify() !== source) return undefined;
  const documents = [...new Composer({ keepSourceTokens: true }).compose(tokens)];
  const document = documents[0];
  if (documents.length !== 1 || !document || document.errors.length > 0) return undefined;

  let expected: unknown = document.toJS();
  for (const { path, value } of edits) {
    const node = document.getIn(path, true);
    if (!isScalar(node) || !node.srcToken) return undefined;
    const parent = path.length > 1 ? document.getIn(path.slice(0, -1), true) : document.contents;
    CST.setScalarValue(node.srcToken, value, {
      afterKey: isMap(parent) && !parent.flow,
      inFlow: isCollection(parent) && parent.flow === true,
      type,
      // Keeps the fallback on one line, with line breaks escaped instead of folded.
      implicitKey: type === Scalar.QUOTE_DOUBLE,
    });
    expected = withValueAt(expected, path, value);
  }
  const text = matchLineEndings(stringify(), source);
  const written = parseDocument(text);
  return {
    text,
    verified: written.errors.length === 0 && isDeepStrictEqual(written.toJS(), expected),
  };
}

/**
 * Replaces each scalar in its source token; every other byte stays. Undefined
 * when a path has no scalar source token (missing key, empty value, alias).
 * Throws when the result does not read back as the old values with exactly
 * these changes.
 */
export function tryApplyYamlScalarEdits(
  source: string,
  edits: readonly YamlScalarEdit[],
): string | undefined {
  // setScalarValue keeps the quoting of the token and does not check types: a
  // plain `true` would become a boolean. Double quotes hold any text.
  for (const type of [undefined, Scalar.QUOTE_DOUBLE] as const) {
    const result = writeScalarTokens(source, edits, type);
    if (!result) return undefined;
    if (result.verified) return result.text;
  }
  const pathLabel = edits.map((edit) => edit.path.join('.')).join(', ');
  throw new Error(
    `YAML value at ${pathLabel} could not be written without changing other values or its type; the file is unchanged.`,
  );
}

/** Index of the first differing line, counted from 1. */
function firstChangedLine(before: string, after: string): number {
  const left = before.split('\n');
  const right = after.split('\n');
  const index = left.findIndex((line, position) => line !== right[position]);
  return (index === -1 ? left.length : index) + 1;
}

/**
 * Full rewrite via Document#toString for changes without a scalar token. Throws
 * when rewriting the unchanged source already alters it (it would reformat lines
 * the change does not own). `firstLine` is the line of the file at which
 * `source` starts, for the message.
 */
export function rewriteYamlDocument(
  source: string,
  update: (document: Document) => void,
  label: string,
  firstLine = 1,
): string {
  const serialize = (document: Document): string =>
    matchLineEndings(document.toString({ lineWidth: 0 }), source);
  const baseline = serialize(parseDocument(source, { keepSourceTokens: true }));
  if (baseline !== source) {
    const line = firstLine + firstChangedLine(source, baseline) - 1;
    throw new Error(
      `${label} cannot be rewritten without reformatting line ${line}, which this change does not touch. Edit the file directly.`,
    );
  }
  const document = parseDocument(source, { keepSourceTokens: true });
  update(document);
  return serialize(document);
}
