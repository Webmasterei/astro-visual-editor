import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { parse as parseJsonc, type ParseError } from 'jsonc-parser';
import { parseDocument } from 'yaml';
import type { NormalizedOptions } from '../options.js';
import { pathParts } from './adapters/shared.js';
import { frontmatter } from './adapters/markdown.js';
import { displayPath, sourceFiles } from './source-discovery.js';
import { isWithin } from './source-files.js';

/**
 * Route-to-file index for the `routeField` option: which content file declares
 * which page route. Built in memory for each search, so it never goes stale.
 * Problems are kept rather than dropped, so the integration can report them.
 */
export interface RouteFileIndex {
  /** Normalized route -> project-relative file, only for routes claimed by exactly one file. */
  fileByRoute: Map<string, string>;
  /** Files in a route directory without a non-empty string at the field (or with a broken header). */
  missingFieldFiles: string[];
  /** Routes claimed by more than one file; they get no preference at all. */
  duplicateRoutes: Array<{ route: string; files: string[] }>;
  /** Configured directories that could not be indexed, with the reason. */
  skippedDirectories: Array<{ directory: string; reason: string }>;
  /** True when a directory listing hit the discovery file limit. */
  truncated: boolean;
}

export interface RouteFileProblem {
  level: 'warn' | 'error';
  message: string;
}

const MAX_LISTED_FILES = 10;
const routeExtensions = new Set(['.md', '.mdx', '.mdoc', '.json', '.jsonc', '.yaml', '.yml']);

/** `/über-uns/`, `/%C3%BCber-uns` and `über-uns` all become `/über-uns`; `/` stays `/`. */
export function normalizeRoute(route: string): string {
  let decoded = route.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Malformed percent-encoding: compare the raw value instead of guessing.
  }
  decoded = decoded.normalize('NFC');
  const withSlash = decoded.startsWith('/') ? decoded : `/${decoded}`;
  const trimmed = withSlash.replace(/\/+$/u, '');
  return trimmed || '/';
}

function valueAt(value: unknown, field: string): unknown {
  let current = value;
  for (const part of pathParts(field)) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string | number, unknown>)[part];
  }
  return current;
}

/** The route declared by one source file, or undefined when the field is missing or unreadable. */
function declaredRoute(source: string, extension: string, field: string): string | undefined {
  let data: unknown;
  if (extension === '.json' || extension === '.jsonc') {
    const errors: ParseError[] = [];
    data = parseJsonc(source, errors, { allowTrailingComma: true });
    if (errors.length > 0) return undefined;
  } else {
    const yamlSource =
      extension === '.md' || extension === '.mdx' || extension === '.mdoc'
        ? frontmatter(source)?.body
        : source;
    if (yamlSource === undefined) return undefined;
    const document = parseDocument(yamlSource);
    if (document.errors.length > 0) return undefined;
    data = document.toJS();
  }
  const route = valueAt(data, field);
  return typeof route === 'string' && route.trim() ? route : undefined;
}

/**
 * Reads every Markdown, MDX, Markdoc, JSON and YAML file below the configured
 * directories and indexes the route each one declares. I/O errors on a
 * directory that exists propagate, so the caller can report them.
 */
export async function buildRouteFileIndex(
  projectRoot: string,
  sourceRoot: string,
  options: NormalizedOptions,
): Promise<RouteFileIndex> {
  const index: RouteFileIndex = {
    fileByRoute: new Map(),
    missingFieldFiles: [],
    duplicateRoutes: [],
    skippedDirectories: [],
    truncated: false,
  };
  const option = options.routeField;
  if (!option) return index;

  const filesByRoute = new Map<string, Set<string>>();
  const seenFiles = new Set<string>();
  for (const directory of option.directories) {
    const fullDirectory = resolve(projectRoot, directory);
    if (!isWithin(sourceRoot, fullDirectory)) {
      index.skippedDirectories.push({ directory, reason: 'it is outside the source directory' });
      continue;
    }
    let listing: { files: string[]; truncated: boolean };
    try {
      listing = await sourceFiles(fullDirectory, options);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        index.skippedDirectories.push({ directory, reason: 'it does not exist' });
        continue;
      }
      throw error;
    }
    index.truncated ||= listing.truncated;
    for (const fullPath of listing.files) {
      const extension = extname(fullPath).toLowerCase();
      if (!routeExtensions.has(extension) || seenFiles.has(fullPath)) continue;
      seenFiles.add(fullPath);
      const filePath = displayPath(projectRoot, fullPath);
      const route = declaredRoute(await readFile(fullPath, 'utf8'), extension, option.field);
      if (route === undefined) {
        index.missingFieldFiles.push(filePath);
        continue;
      }
      const normalized = normalizeRoute(route);
      const owners = filesByRoute.get(normalized) ?? new Set<string>();
      owners.add(filePath);
      filesByRoute.set(normalized, owners);
    }
  }
  for (const [route, owners] of filesByRoute) {
    const files = [...owners].sort();
    if (files.length === 1) index.fileByRoute.set(route, files[0]!);
    else index.duplicateRoutes.push({ route, files });
  }
  index.missingFieldFiles.sort();
  index.duplicateRoutes.sort((left, right) => left.route.localeCompare(right.route));
  return index;
}

/** The single file that declares `route`, or undefined (no file, or a duplicate). */
export function findRouteFile(index: RouteFileIndex, route: string): string | undefined {
  return index.fileByRoute.get(normalizeRoute(route));
}

/**
 * The file whose SEO fields the dialog edits for `route`: the declaring file,
 * an error for a route claimed by several files, or else the requested file.
 */
export function resolveSeoFilePath(
  index: RouteFileIndex,
  route: string,
  requestedFilePath: string,
): { filePath: string } | { error: string } {
  const normalized = normalizeRoute(route);
  const owner = index.fileByRoute.get(normalized);
  if (owner) return { filePath: owner };
  const duplicate = index.duplicateRoutes.find((entry) => entry.route === normalized);
  if (duplicate)
    return { error: `Route ${normalized} is claimed by ${duplicate.files.join(', ')}.` };
  return { filePath: requestedFilePath };
}

function listFiles(files: string[]): string {
  const shown = files.slice(0, MAX_LISTED_FILES).join(', ');
  return files.length > MAX_LISTED_FILES
    ? `${shown} and ${files.length - MAX_LISTED_FILES} more`
    : shown;
}

/** Human-readable problems of an index, for the dev-server log. Empty when all is well. */
export function describeRouteFileProblems(
  index: RouteFileIndex,
  field: string,
): RouteFileProblem[] {
  const problems: RouteFileProblem[] = [];
  for (const { directory, reason } of index.skippedDirectories) {
    problems.push({
      level: 'warn',
      message: `Route field directory ${directory} is skipped because ${reason}.`,
    });
  }
  if (index.truncated) {
    problems.push({
      level: 'warn',
      message:
        'Route field directories hold more files than one source search reads; some routes are not indexed.',
    });
  }
  if (index.missingFieldFiles.length > 0) {
    problems.push({
      level: 'warn',
      message: `Route field "${field}" is missing in ${index.missingFieldFiles.length} file(s): ${listFiles(index.missingFieldFiles)}`,
    });
  }
  for (const { route, files } of index.duplicateRoutes) {
    problems.push({
      level: 'error',
      message: `Route ${route} is claimed by ${files.join(', ')}; no route preference applies.`,
    });
  }
  return problems;
}
