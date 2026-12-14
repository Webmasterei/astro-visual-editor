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
