import type {
  ClientEditorConfig,
  EditabilityPolicy,
  RouteFieldAutomaticMatch,
  SourceCandidate,
  SourceDiscoveryBatchResult,
} from '../shared/types.js';

export function routeFallback(pathname: string): string {
  const clean = pathname.replace(/\/$/u, '') || '/';
  return clean === '/' ? 'src/pages/index.astro' : `src/pages${clean}.astro`;
}

/**
 * Zero-step acceptance: a single candidate in the whole source tree, or else
 * the one candidate the routeField option assigns to this route. Anything
 * else stays ambiguous and keeps the confirm flow. With 'route-file' a single
 * candidate in another file is not accepted either.
 */
export function selectAutomaticCandidate(
  candidates: SourceCandidate[],
  automaticMatch: RouteFieldAutomaticMatch = 'any-file',
): SourceCandidate | undefined {
  if (automaticMatch === 'any-file' && candidates.length === 1) return candidates[0];
  const routeOwned = candidates.filter((candidate) => candidate.routeFieldMatch);
  return routeOwned.length === 1 ? routeOwned[0] : undefined;
}

/** The candidate "Find source" assigns without showing the dialog. */
export function selectSetupCandidate(
  candidates: SourceCandidate[],
  automaticMatch: RouteFieldAutomaticMatch = 'any-file',
): SourceCandidate | undefined {
  if (automaticMatch === 'route-file') return selectAutomaticCandidate(candidates, automaticMatch);
  const exact = candidates.filter((candidate) => candidate.confidence === 'exact');
  if (exact.length === 1) return exact[0];
  return candidates.length === 1 ? candidates[0] : undefined;
}

/** Shown when a source has no structured path, as in the inspector. */
export const LITERAL_SOURCE_LABEL = 'Literal rendered text';

/** Field path and line of a candidate, e.g. "frontmatter.eyebrow · line 3". */
export function formatSourceCandidateLocation(
  candidate: Pick<SourceCandidate, 'sourcePath' | 'line'>,
): string {
  return `${candidate.sourcePath ?? LITERAL_SOURCE_LABEL} · line ${candidate.line}`;
}

export interface SourceResolution {
  filePath: string;
  sourcePath?: string;
  proven: boolean;
  kind: 'annotation' | 'selector' | 'policy' | 'route' | 'inferred' | 'fallback';
  reason: string;
  sharedRouteCount?: number;
}

export interface InferredSource {
  filePath: string;
  sourcePath?: string;
}

/**
 * Zero-step resolution registry: sources proven at runtime because the
 * server found exactly one literal occurrence of the element's text. Kept
 * per route so navigation cannot leak a match across pages; save-time
 * validation independently re-verifies every write against the file.
 */
const inferredSources = new Map<string, Map<string, InferredSource>>();

export function registerInferredSource(
  route: string,
  selector: string,
  source: InferredSource,
): void {
  const forRoute = inferredSources.get(route) ?? new Map<string, InferredSource>();
  forRoute.set(selector, source);
  inferredSources.set(route, forRoute);
}

function inferredSourceFor(route: string, element: HTMLElement): InferredSource | undefined {
  const forRoute = inferredSources.get(route);
  if (!forRoute) return undefined;
  for (const [selector, source] of forRoute) {
    try {
      if (element.matches(selector)) return source;
    } catch {
      // Selector came from this client; ignore anything the browser rejects.
    }
  }
  return undefined;
}

/**
 * Why the automatic first pass left a text unresolved. Only filled with
 * showDiscoveryReasons; the key is the selector from the inventory, as in
 * `inferredSources`.
 */
export type DiscoveryOutcome =
  | { kind: 'pending' }
  | { kind: 'over-limit'; limit: number }
  | {
      kind: 'ambiguous';
      candidateCount: number;
      fileCount: number;
      routeFileCandidateCount: number;
    }
  | {
      kind: 'outside-route-file';
      candidateCount: number;
      fileCount: number;
      /** Missing when the route has no single file of its own. */
      routeFile?: string;
    }
  | { kind: 'not-found'; searchedFileCount: number; truncated: boolean }
  | { kind: 'partial-word'; partialMatchCount: number }
  | { kind: 'inside-markup'; markupMatchCount: number }
  | { kind: 'failed'; error: string };

const discoveryOutcomesByRoute = new Map<string, Map<string, DiscoveryOutcome>>();

export function registerDiscoveryOutcome(
  route: string,
  selector: string,
  outcome: DiscoveryOutcome,
): void {
  const forRoute = discoveryOutcomesByRoute.get(route) ?? new Map<string, DiscoveryOutcome>();
  forRoute.set(selector, outcome);
  discoveryOutcomesByRoute.set(route, forRoute);
}

export function findDiscoveryOutcome(
  route: string,
  selector: string,
): DiscoveryOutcome | undefined {
  return discoveryOutcomesByRoute.get(route)?.get(selector);
}

/**
 * Registers 'pending' for the first `limit` selectors and 'over-limit' for the
 * rest; returns the selectors of the batch that is sent to the server.
 */
export function registerZeroStepBatch(route: string, selectors: string[], limit: number): string[] {
  const batch = selectors.slice(0, limit);
  for (const selector of batch) registerDiscoveryOutcome(route, selector, { kind: 'pending' });
  for (const selector of selectors.slice(limit))
    registerDiscoveryOutcome(route, selector, { kind: 'over-limit', limit });
  return batch;
}

/** What the automatic pass accepted for the route, from the options and the server answer. */
export interface DiscoveryContext {
  automaticMatch?: RouteFieldAutomaticMatch;
  routeFile?: string | null;
}

/** Counts from before the server's cut, else those of the delivered candidates. */
function countCandidates(entry: SourceDiscoveryBatchResult): {
  candidateCount: number;
  fileCount: number;
} {
  return {
    candidateCount: entry.candidateCount ?? entry.candidates.length,
    fileCount:
      entry.fileCount ?? new Set(entry.candidates.map((candidate) => candidate.filePath)).size,
  };
}

/** Undefined when selectAutomaticCandidate accepts the entry. */
export function buildDiscoveryOutcome(
  entry: SourceDiscoveryBatchResult,
  searchedFileCount: number,
  truncated: boolean,
  context: DiscoveryContext = {},
): DiscoveryOutcome | undefined {
  if (selectAutomaticCandidate(entry.candidates, context.automaticMatch)) return undefined;
  if (
    context.automaticMatch === 'route-file' &&
    entry.candidates.length > 0 &&
    !entry.candidates.some((candidate) => candidate.routeFieldMatch)
  ) {
    return {
      kind: 'outside-route-file',
      ...countCandidates(entry),
      ...(context.routeFile ? { routeFile: context.routeFile } : {}),
    };
  }
  if (entry.candidates.length >= 2) {
    return {
      kind: 'ambiguous',
      ...countCandidates(entry),
      routeFileCandidateCount: entry.candidates.filter((candidate) => candidate.routeFieldMatch)
        .length,
    };
  }
  if ((entry.partialMatchCount ?? 0) > 0)
    return { kind: 'partial-word', partialMatchCount: entry.partialMatchCount! };
  if ((entry.markupMatchCount ?? 0) > 0)
    return { kind: 'inside-markup', markupMatchCount: entry.markupMatchCount! };
  return { kind: 'not-found', searchedFileCount, truncated };
}

function sharedRouteCount(element: HTMLElement): number | undefined {
  const routes = element
    .closest<HTMLElement>('[data-astro-edit-shared-routes]')
    ?.dataset.astroEditSharedRoutes?.split(',')
    .map((route) => route.trim())
    .filter(Boolean);
  return routes && routes.length > 1 ? new Set(routes).size : undefined;
}

function annotatedReason(element: HTMLElement): string {
  const origin = element.closest<HTMLElement>('[data-astro-edit-origin]')?.dataset.astroEditOrigin;
  const shared = sharedRouteCount(element);
  const originCopy = origin ? ` Confirmed as ${origin.replaceAll('-', ' ')}.` : '';
  const sharedCopy = shared ? ` This value is shared by ${shared} routes.` : '';
  return `Confirmed by a source annotation.${originCopy}${sharedCopy}`;
}

export function sourceResolutionFor(
  element: HTMLElement,
  config: ClientEditorConfig,
  policy?: EditabilityPolicy,
): SourceResolution {
  const annotatedOwner = element.closest<HTMLElement>('[data-astro-edit-file]');
  const explicit = annotatedOwner?.dataset.astroEditFile;
  const sourcePath = annotatedOwner?.dataset.astroEditPath;
  if (explicit) {
    return {
      filePath: explicit,
      sourcePath,
      proven: true,
      kind: 'annotation',
      reason: annotatedReason(element),
      sharedRouteCount: sharedRouteCount(element),
    };
  }
  for (const [selector, filePath] of Object.entries(config.selectorMappings)) {
    try {
      if (element.closest(selector)) {
        return {
          filePath,
          sourcePath,
          proven: true,
          kind: 'selector',
          reason: `Confirmed by selector mapping “${selector}”.`,
        };
      }
    } catch {
      // Configuration is also server-validated; ignore a selector unsupported by this browser.
    }
  }
  const path = window.location.pathname;
  const policyRule = policy?.rules.find((rule) => {
    if (rule.route !== path || rule.effect !== 'allow' || !rule.filePath) return false;
    try {
      return element.matches(rule.selector);
    } catch {
      return false;
    }
  });
  if (policyRule?.filePath) {
    return {
      filePath: policyRule.filePath,
      sourcePath: policyRule.sourcePath ?? sourcePath,
      proven: true,
      kind: 'policy',
      reason: 'Confirmed by the saved editability policy.',
    };
  }
  const mapped = config.fileMappings[path] ?? config.fileMappings[path.replace(/\/$/u, '')];
  if (mapped)
    return {
      filePath: mapped,
      sourcePath,
      proven: true,
      kind: 'route',
      reason: 'Confirmed by the page route mapping.',
    };
  const inferred = inferredSourceFor(path, element);
  if (inferred)
    return {
      filePath: inferred.filePath,
      sourcePath: inferred.sourcePath ?? sourcePath,
      proven: true,
      kind: 'inferred',
      reason: 'Matched automatically to its single exact source occurrence.',
    };
  return {
    filePath: routeFallback(path),
    sourcePath,
    proven: false,
    kind: 'fallback',
    reason: 'Only a route-based source candidate is available.',
  };
}

export function sourceFileFor(
  element: HTMLElement,
  config: ClientEditorConfig,
  policy?: EditabilityPolicy,
): string {
  return sourceResolutionFor(element, config, policy).filePath;
}

/** The annotation attributes as on HTMLElement#dataset. */
export interface SourceFieldAttributes {
  astroEditFile?: string;
  astroEditPath?: string;
  astroVeGeneratedRegion?: string;
}

/** The field the element itself declares; undefined for generated regions. */
export function findOwnSourceField(
  dataset: SourceFieldAttributes,
): { filePath: string; sourcePath: string } | undefined {
  if (dataset.astroVeGeneratedRegion === 'true') return undefined;
  const filePath = dataset.astroEditFile?.trim();
  const sourcePath = dataset.astroEditPath?.trim();
  return filePath && sourcePath ? { filePath, sourcePath } : undefined;
}

/**
 * True when the option is on, the element declares its own field and it holds
 * nested elements (links, emphasis): its text is then edited as the field's
 * source value instead of on the page.
 */
export function isSourceValueTarget(
  dataset: SourceFieldAttributes,
  childElementCount: number,
  enabled: boolean,
): boolean {
  return enabled && childElementCount > 0 && findOwnSourceField(dataset) !== undefined;
}

/** The nearest element (self included) edited as a source value, if any. */
export function findSourceValueOwner(
  element: HTMLElement,
  config: Pick<ClientEditorConfig, 'allowSourceValueEditing'>,
): HTMLElement | undefined {
  if (!config.allowSourceValueEditing) return undefined;
  const owner = element.closest<HTMLElement>('[data-astro-edit-file][data-astro-edit-path]');
  if (!owner) return undefined;
  return isSourceValueTarget(owner.dataset, owner.children.length, true) ? owner : undefined;
}

export function selectorFor(element: HTMLElement): string {
  if (element.id) return `#${CSS.escape(element.id)}`;
  const editableId = element.dataset.astroEditId;
  if (editableId) return `[data-astro-edit-id="${CSS.escape(editableId)}"]`;
  const ownField = findOwnSourceField(element.dataset);
  if (ownField) {
    return `[data-astro-edit-file="${CSS.escape(ownField.filePath)}"][data-astro-edit-path="${CSS.escape(ownField.sourcePath)}"]`;
  }
  const sectionOwner = element.closest<HTMLElement>('[data-section]');
  const sectionId =
    sectionOwner?.dataset.astroVeGeneratedSection === 'true'
      ? undefined
      : sectionOwner?.dataset.section;
  const parts: string[] = [];
  let current: HTMLElement | null = element;
  while (current && parts.length < 5 && current !== document.body) {
    let part = current.tagName.toLowerCase();
    const generatedSection = current.dataset.astroVeGeneratedSection === 'true';
    if (current.dataset.section && !generatedSection)
      part += `[data-section="${CSS.escape(current.dataset.section)}"]`;
    else if (current.classList.length > 0) part += `.${CSS.escape(current.classList[0] ?? '')}`;
    if ((!current.dataset.section || generatedSection) && current.parentElement) {
      let matchingSiblings: Element[] = [];
      try {
        matchingSiblings = [...current.parentElement.children].filter((sibling) =>
          sibling.matches(part),
        );
      } catch {
        matchingSiblings = [];
      }
      if (matchingSiblings.length > 1) {
        const sameTag = [...current.parentElement.children].filter(
          (sibling) => sibling.tagName === current!.tagName,
        );
        part += `:nth-of-type(${sameTag.indexOf(current) + 1})`;
      }
    }
    parts.unshift(part);
    if (current.dataset.section && !generatedSection) break;
    current = current.parentElement;
  }
  const selector = parts.join(' > ');
  return sectionId && !selector.includes('data-section')
    ? `[data-section="${CSS.escape(sectionId)}"] ${selector}`
    : selector;
}

export function regionIdFor(region: HTMLElement): string {
  return region.dataset.astroEditRegion?.trim() || 'default';
}
