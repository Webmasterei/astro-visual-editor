import { describe, expect, it } from 'vitest';
import { formatDiscoveryExplanation, lockExplanation } from '../src/client/editability.js';
import {
  buildDiscoveryOutcome,
  findDiscoveryOutcome,
  registerDiscoveryOutcome,
  registerZeroStepBatch,
  type DiscoveryOutcome,
} from '../src/client/source-resolver.js';
import type { ClientEditorConfig, SourceCandidate } from '../src/shared/types.js';

function candidate(filePath: string, line: number, routeFieldMatch = false): SourceCandidate {
  return {
    id: `${filePath}:${line}`,
    filePath,
    format: 'markdown',
    line,
    confidence: 'likely',
    reason: 'Exact Markdown body text.',
    ...(routeFieldMatch ? { routeFieldMatch: true } : {}),
  };
}

const setupConfig = { showEditorSetup: true, canManageEditability: true, routeFieldEnabled: false };
const plainConfig = {
  showEditorSetup: false,
  canManageEditability: false,
  routeFieldEnabled: false,
};

describe('buildDiscoveryOutcome', () => {
  it('returns nothing when the automatic pass accepts the entry', () => {
    expect(
      buildDiscoveryOutcome({ selector: 'p', candidates: [candidate('a.md', 1)] }, 4, false),
    ).toBeUndefined();
    expect(
      buildDiscoveryOutcome(
        { selector: 'p', candidates: [candidate('a.md', 1), candidate('b.md', 1, true)] },
        4,
        false,
      ),
    ).toBeUndefined();
  });

  it('reports an ambiguous text with the counts from before the cut', () => {
    const candidates = Array.from({ length: 20 }, (_, index) =>
      candidate(`f${index % 3}.md`, index),
    );
    expect(
      buildDiscoveryOutcome(
        { selector: 'p', candidates, candidateCount: 25, fileCount: 3 },
        9,
        false,
      ),
    ).toEqual({ kind: 'ambiguous', candidateCount: 25, fileCount: 3, routeFileCandidateCount: 0 });
  });

  it('falls back to the delivered candidates when the server sent no counts', () => {
    expect(
      buildDiscoveryOutcome(
        { selector: 'p', candidates: [candidate('a.md', 1), candidate('a.md', 5)] },
        2,
        false,
      ),
    ).toEqual({ kind: 'ambiguous', candidateCount: 2, fileCount: 1, routeFileCandidateCount: 0 });
  });

  it('counts the candidates of the page’s own file', () => {
    const outcome = buildDiscoveryOutcome(
      {
        selector: 'p',
        candidates: [candidate('a.md', 1, true), candidate('a.md', 4, true), candidate('b.md', 1)],
      },
      3,
      false,
    );
    expect(outcome).toMatchObject({ kind: 'ambiguous', routeFileCandidateCount: 2 });
  });

  it('reports a text found only inside words', () => {
    expect(
      buildDiscoveryOutcome({ selector: 'p', candidates: [], partialMatchCount: 1 }, 5, false),
    ).toEqual({ kind: 'partial-word', partialMatchCount: 1 });
  });

  it('reports a text found nowhere, with the truncation flag', () => {
    expect(buildDiscoveryOutcome({ selector: 'p', candidates: [] }, 7, true)).toEqual({
      kind: 'not-found',
      searchedFileCount: 7,
      truncated: true,
    });
  });
});

describe('discovery outcome register', () => {
  it('marks the first limit selectors pending and the rest over the limit', () => {
    const route = '/limit/';
    const batch = registerZeroStepBatch(route, ['a', 'b', 'c'], 2);
    expect(batch).toEqual(['a', 'b']);
    expect(findDiscoveryOutcome(route, 'a')).toEqual({ kind: 'pending' });
    expect(findDiscoveryOutcome(route, 'b')).toEqual({ kind: 'pending' });
    expect(findDiscoveryOutcome(route, 'c')).toEqual({ kind: 'over-limit', limit: 2 });
  });

  it('handles the limit boundary exactly', () => {
    expect(registerZeroStepBatch('/edge-1/', ['a', 'b'], 1)).toEqual(['a']);
    expect(findDiscoveryOutcome('/edge-1/', 'b')).toEqual({ kind: 'over-limit', limit: 1 });
    expect(registerZeroStepBatch('/edge-2/', ['a', 'b'], 2)).toEqual(['a', 'b']);
    expect(findDiscoveryOutcome('/edge-2/', 'b')).toEqual({ kind: 'pending' });
    expect(registerZeroStepBatch('/edge-3/', ['a', 'b'], 3)).toEqual(['a', 'b']);
  });

  it('keeps outcomes per route and replaces a pending one', () => {
    registerDiscoveryOutcome('/one/', 'p', { kind: 'pending' });
    registerDiscoveryOutcome('/one/', 'p', {
      kind: 'not-found',
      searchedFileCount: 1,
      truncated: false,
    });
    expect(findDiscoveryOutcome('/one/', 'p')).toMatchObject({ kind: 'not-found' });
    expect(findDiscoveryOutcome('/two/', 'p')).toBeUndefined();
  });
});

describe('formatDiscoveryExplanation', () => {
  const ambiguous = (overrides: Partial<Extract<DiscoveryOutcome, { kind: 'ambiguous' }>> = {}) =>
    ({
      kind: 'ambiguous',
      candidateCount: 2,
      fileCount: 1,
      routeFileCandidateCount: 0,
      ...overrides,
    }) satisfies DiscoveryOutcome;

  it('says that the search is still running', () => {
    const text = formatDiscoveryExplanation({ kind: 'pending' }, plainConfig);
    expect(text.summary).toBe('The editor is still searching the source files for this text.');
    expect(text.custom).toBe(false);
  });

  it('names the zeroStepTextLimit for texts beyond the first pass', () => {
    const text = formatDiscoveryExplanation({ kind: 'over-limit', limit: 60 }, plainConfig);
    expect(text.summary).toContain('first 60 unresolved texts');
    expect(text.summary).toContain('zeroStepTextLimit');
    expect(text.action).toContain('raise zeroStepTextLimit');
  });

  it('counts occurrences and files, singular and plural', () => {
    expect(formatDiscoveryExplanation(ambiguous(), plainConfig).summary).toContain(
      'occurs 2 times in one source file',
    );
    expect(
      formatDiscoveryExplanation(ambiguous({ candidateCount: 25, fileCount: 4 }), plainConfig)
        .summary,
    ).toContain('occurs 25 times in 4 source files');
  });

  it('adds the page’s own file only with routeField', () => {
    const withRoute = { ...plainConfig, routeFieldEnabled: true };
    expect(formatDiscoveryExplanation(ambiguous(), plainConfig).summary).not.toContain('own file');
    expect(formatDiscoveryExplanation(ambiguous(), withRoute).summary).toContain(
      'None of them is in this page’s own file.',
    );
    expect(
      formatDiscoveryExplanation(ambiguous({ routeFileCandidateCount: 2 }), withRoute).summary,
    ).toContain('2 of them are in this page’s own file.');
  });

  it('points to Editor Setup only when the owner can open it', () => {
    expect(formatDiscoveryExplanation(ambiguous(), setupConfig).action).toContain('Find source');
    expect(formatDiscoveryExplanation(ambiguous(), plainConfig).action).toContain('developer');
  });

  it('explains a text that was not found, with and without truncation', () => {
    const text = formatDiscoveryExplanation(
      { kind: 'not-found', searchedFileCount: 12, truncated: false },
      plainConfig,
    );
    expect(text.summary).toBe(
      'This text does not occur literally in any of the 12 searched source files.',
    );
    expect(
      formatDiscoveryExplanation(
        { kind: 'not-found', searchedFileCount: 12, truncated: true },
        plainConfig,
      ).summary,
    ).toContain('stopped at its file limit');
  });

  it('explains a text found only as part of a longer word', () => {
    const once = formatDiscoveryExplanation(
      { kind: 'partial-word', partialMatchCount: 1 },
      plainConfig,
    );
    expect(once.summary).toContain('(once)');
    expect(once.summary).toContain("markdownBodyMatch: 'whole'");
    expect(
      formatDiscoveryExplanation({ kind: 'partial-word', partialMatchCount: 3 }, plainConfig)
        .summary,
    ).toContain('(3 times)');
  });

  it('turns a failed search into a reason instead of silence', () => {
    const text = formatDiscoveryExplanation({ kind: 'failed', error: 'Disk full' }, plainConfig);
    expect(text.summary).toBe('The automatic source search failed: Disk full');
    expect(text.action).toBe('Reload the page to search again.');
  });
});

describe('lockExplanation with discovery reasons', () => {
  const route = '/reasons/';
  const element = (annotated = false, matches: string[] = []) =>
    ({
      closest: (selector: string) =>
        annotated && selector === '[data-astro-edit-locked-reason]'
          ? { getAttribute: () => 'Set by the page.' }
          : matches.includes(selector)
            ? {}
            : null,
    }) as unknown as HTMLElement;
  const baseConfig = {
    lockedAreaMessages: [],
    showEditorSetup: false,
    canManageEditability: false,
    routeFieldEnabled: false,
    showDiscoveryReasons: true,
  } as unknown as ClientEditorConfig;

  registerDiscoveryOutcome(route, 'main > p', {
    kind: 'not-found',
    searchedFileCount: 3,
    truncated: false,
  });

  it('keeps the default sentence when the option is off', () => {
    const result = lockExplanation(
      { element: element(), status: 'unresolved', selector: 'main > p' },
      { ...baseConfig, showDiscoveryReasons: false } as ClientEditorConfig,
      route,
    );
    expect(result.summary).toContain('generated automatically');
  });

  it('shows the reason when the option is on', () => {
    const result = lockExplanation(
      { element: element(), status: 'unresolved', selector: 'main > p' },
      baseConfig,
      route,
    );
    expect(result.summary).toContain('does not occur literally in any of the 3 searched');
    expect(result.custom).toBe(false);
  });

  it('falls back to the default sentence without an outcome for the selector', () => {
    const result = lockExplanation(
      { element: element(), status: 'unresolved', selector: 'main > h1' },
      baseConfig,
      route,
    );
    expect(result.summary).toContain('generated automatically');
  });

  it('lets a project message win over the reason', () => {
    const config = {
      ...baseConfig,
      lockedAreaMessages: [{ selector: '.legal', message: 'Handled by legal.' }],
    } as unknown as ClientEditorConfig;
    const result = lockExplanation(
      { element: element(false, ['.legal']), status: 'unresolved', selector: 'main > p' },
      config,
      route,
    );
    expect(result.summary).toBe('Handled by legal.');
  });

  it('lets the page attribute win over the reason', () => {
    const result = lockExplanation(
      { element: element(true), status: 'unresolved', selector: 'main > p' },
      baseConfig,
      route,
    );
    expect(result.summary).toBe('Set by the page.');
  });

  it('leaves other statuses alone', () => {
    const result = lockExplanation(
      { element: element(), status: 'unsafe', selector: 'main > p' },
      baseConfig,
      route,
    );
    expect(result.summary).toContain('other content inside it');
  });
});

describe('discovery outcome with automaticMatch route-file', () => {
  const context = { automaticMatch: 'route-file', routeFile: 'src/content/own.md' } as const;
  const build = (
    candidates: SourceCandidate[],
    overrides: { partialMatchCount?: number; routeFile?: string | null } = {},
  ) =>
    buildDiscoveryOutcome(
      { selector: 'p', candidates, partialMatchCount: overrides.partialMatchCount },
      6,
      false,
      { ...context, ...('routeFile' in overrides ? { routeFile: overrides.routeFile } : {}) },
    );

  it('reports a single candidate outside the route file', () => {
    expect(build([candidate('a.md', 1)])).toEqual({
      kind: 'outside-route-file',
      candidateCount: 1,
      fileCount: 1,
      routeFile: 'src/content/own.md',
    });
  });

  it('counts several candidates outside the route file', () => {
    expect(build([candidate('a.md', 1), candidate('b.md', 1)])).toMatchObject({
      kind: 'outside-route-file',
      candidateCount: 2,
      fileCount: 2,
    });
  });

  it('names no file for a route without one', () => {
    const outcome = build([candidate('a.md', 1)], { routeFile: null });
    expect(outcome).toEqual({ kind: 'outside-route-file', candidateCount: 1, fileCount: 1 });
  });

  it('keeps the other outcomes', () => {
    expect(build([candidate('own.md', 1, true)])).toBeUndefined();
    expect(build([candidate('own.md', 1, true), candidate('own.md', 4, true)])).toMatchObject({
      kind: 'ambiguous',
      routeFileCandidateCount: 2,
    });
    expect(build([], { partialMatchCount: 2 })).toEqual({
      kind: 'partial-word',
      partialMatchCount: 2,
    });
    expect(build([])).toMatchObject({ kind: 'not-found' });
  });

  it('says that only the page’s own file is matched', () => {
    const text = formatDiscoveryExplanation(
      {
        kind: 'outside-route-file',
        candidateCount: 1,
        fileCount: 1,
        routeFile: 'src/content/own.md',
      },
      setupConfig,
    );
    expect(text.summary).toBe(
      'This text is not in this page’s own file (src/content/own.md). It occurs once in one source file, and only the page’s own file is matched automatically.',
    );
    expect(text.action).toContain('Find source');
    expect(text.custom).toBe(false);
  });

  it('says that the page has no file of its own', () => {
    const text = formatDiscoveryExplanation(
      { kind: 'outside-route-file', candidateCount: 3, fileCount: 2 },
      plainConfig,
    );
    expect(text.summary).toBe(
      'This page has no source file of its own, so none of its texts is matched automatically. This text occurs 3 times in 2 source files.',
    );
    expect(text.action).toContain('developer');
  });
});

describe('discovery outcome for a text inside Markdoc markup', () => {
  it('is reported after a partial word and before not found', () => {
    expect(
      buildDiscoveryOutcome({ selector: 'p', candidates: [], markupMatchCount: 1 }, 6, false),
    ).toEqual({ kind: 'inside-markup', markupMatchCount: 1 });
    expect(
      buildDiscoveryOutcome(
        { selector: 'p', candidates: [], partialMatchCount: 1, markupMatchCount: 1 },
        6,
        false,
      ),
    ).toEqual({ kind: 'partial-word', partialMatchCount: 1 });
  });

  it('says that the editor does not change markup', () => {
    const text = formatDiscoveryExplanation(
      { kind: 'inside-markup', markupMatchCount: 2 },
      setupConfig,
    );
    expect(text).toEqual({
      summary:
        'This text occurs only inside Markdoc markup (a tag, code fence or comment; 2 times), which the editor does not change.',
      action: 'Change it in the source file.',
      custom: false,
    });
  });
});
