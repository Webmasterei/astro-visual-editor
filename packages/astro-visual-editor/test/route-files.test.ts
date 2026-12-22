import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatSourceCandidateLocation,
  selectAutomaticCandidate,
  selectSetupCandidate,
} from '../src/client/source-resolver.js';
import { normalizeOptions } from '../src/options.js';
import {
  buildRouteFileIndex,
  describeRouteFileProblems,
  findRouteFile,
  normalizeRoute,
  resolveSeoFilePath,
} from '../src/server/route-files.js';
import type { SourceCandidate } from '../src/shared/types.js';

async function project(files: Record<string, string>): Promise<{ root: string; src: string }> {
  const root = await mkdtemp(join(tmpdir(), 'ave-route-files-'));
  const src = join(root, 'src');
  for (const [path, contents] of Object.entries(files)) {
    const full = join(root, path);
    await mkdir(join(full, '..'), { recursive: true });
    await writeFile(full, contents);
  }
  await mkdir(src, { recursive: true });
  return { root, src };
}

function candidate(overrides: Partial<SourceCandidate>): SourceCandidate {
  return {
    id: overrides.filePath ?? 'id',
    filePath: 'src/content/a.md',
    sourcePath: 'frontmatter.title',
    format: 'markdown',
    line: 2,
    confidence: 'likely',
    reason: 'Exact structured value at frontmatter.title.',
    ...overrides,
  };
}

describe('normalizeRoute', () => {
  it('drops a trailing slash but keeps the root', () => {
    expect(normalizeRoute('/guides/welcome/')).toBe('/guides/welcome');
    expect(normalizeRoute('/guides/welcome')).toBe('/guides/welcome');
    expect(normalizeRoute('/')).toBe('/');
    expect(normalizeRoute('')).toBe('/');
  });

  it('adds a leading slash and decodes percent-encoding', () => {
    expect(normalizeRoute('guides/welcome')).toBe('/guides/welcome');
    expect(normalizeRoute('/%C3%BCber-uns')).toBe('/über-uns');
    expect(normalizeRoute('/über-uns/')).toBe(normalizeRoute('/%C3%BCber-uns'));
  });

  it('keeps a malformed percent sequence as written', () => {
    expect(normalizeRoute('/100%-sure/')).toBe('/100%-sure');
  });
});

describe('buildRouteFileIndex', () => {
  const routeField = { field: 'route', directories: ['src/content/guides'] };

  it('indexes Markdown frontmatter and JSON root keys, including dotted fields', async () => {
    const { root, src } = await project({
      'src/content/guides/welcome.md': '---\nroute: /guides/welcome/\ntitle: Welcome\n---\nBody\n',
      'src/content/guides/data.json': '{ "route": "/guides/data", "title": "Data" }\n',
      'src/content/guides/nested.yaml': 'meta:\n  route: /nested/\n',
    });
    const index = await buildRouteFileIndex(root, src, normalizeOptions({ routeField }));
    expect(findRouteFile(index, '/guides/welcome')).toBe('src/content/guides/welcome.md');
    expect(findRouteFile(index, '/guides/welcome/')).toBe('src/content/guides/welcome.md');
    expect(findRouteFile(index, '/guides/data/')).toBe('src/content/guides/data.json');
    expect(index.missingFieldFiles).toEqual(['src/content/guides/nested.yaml']);

    const dotted = await buildRouteFileIndex(
      root,
      src,
      normalizeOptions({
        routeField: { field: 'meta.route', directories: ['src/content/guides'] },
      }),
    );
    expect(findRouteFile(dotted, '/nested')).toBe('src/content/guides/nested.yaml');
  });

  it('reports a missing field, a non-string value and a broken header', async () => {
    const { root, src } = await project({
      'src/content/guides/ok.md': '---\nroute: /ok/\n---\n',
      'src/content/guides/no-field.md': '---\ntitle: No route\n---\n',
      'src/content/guides/number.md': '---\nroute: 42\n---\n',
      'src/content/guides/empty.md': '---\nroute: "  "\n---\n',
      'src/content/guides/broken.md': '---\nroute: [unclosed\n---\n',
      'src/content/guides/no-header.md': 'Just a body.\n',
      'src/content/guides/page.astro': '<p>Astro files never declare a route field.</p>\n',
    });
    const index = await buildRouteFileIndex(root, src, normalizeOptions({ routeField }));
    expect([...index.fileByRoute.entries()]).toEqual([['/ok', 'src/content/guides/ok.md']]);
    expect(index.missingFieldFiles).toEqual([
      'src/content/guides/broken.md',
      'src/content/guides/empty.md',
      'src/content/guides/no-field.md',
      'src/content/guides/no-header.md',
      'src/content/guides/number.md',
    ]);
  });

  it('gives a route claimed by two files no preference at all', async () => {
    const { root, src } = await project({
      'src/content/guides/one.md': '---\nroute: /shared/\n---\n',
      'src/content/guides/two.md': '---\nroute: /%73hared\n---\n',
    });
    const index = await buildRouteFileIndex(root, src, normalizeOptions({ routeField }));
    expect(findRouteFile(index, '/shared/')).toBeUndefined();
    expect(index.duplicateRoutes).toEqual([
      { route: '/shared', files: ['src/content/guides/one.md', 'src/content/guides/two.md'] },
    ]);
  });

  it('skips directories outside the source directory or missing on disk', async () => {
    const { root, src } = await project({
      'content/outside.md': '---\nroute: /outside/\n---\n',
    });
    const index = await buildRouteFileIndex(
      root,
      src,
      normalizeOptions({ routeField: { field: 'route', directories: ['content', 'src/gone'] } }),
    );
    expect(index.fileByRoute.size).toBe(0);
    expect(index.skippedDirectories).toEqual([
      { directory: 'content', reason: 'it is outside the source directory' },
      { directory: 'src/gone', reason: 'it does not exist' },
    ]);
  });

  it('is empty when the option is off', async () => {
    const { root, src } = await project({ 'src/content/guides/a.md': '---\nroute: /a/\n---\n' });
    const index = await buildRouteFileIndex(root, src, normalizeOptions());
    expect(index.fileByRoute.size).toBe(0);
    expect(describeRouteFileProblems(index, 'route')).toEqual([]);
  });
});

describe('describeRouteFileProblems', () => {
  it('warns about missing fields and skipped directories and errors on duplicates', () => {
    const problems = describeRouteFileProblems(
      {
        fileByRoute: new Map(),
        missingFieldFiles: ['src/content/a.md', 'src/content/b.md'],
        duplicateRoutes: [{ route: '/x', files: ['src/content/c.md', 'src/content/d.md'] }],
        skippedDirectories: [
          { directory: 'content', reason: 'it is outside the source directory' },
        ],
        truncated: false,
      },
      'route',
    );
    expect(problems).toEqual([
      {
        level: 'warn',
        message:
          'Route field directory content is skipped because it is outside the source directory.',
      },
      {
        level: 'warn',
        message: 'Route field "route" is missing in 2 file(s): src/content/a.md, src/content/b.md',
      },
      {
        level: 'error',
        message:
          'Route /x is claimed by src/content/c.md, src/content/d.md; no route preference applies.',
      },
    ]);
  });

  it('bounds a long list of files', () => {
    const files = Array.from({ length: 12 }, (_, index) => `src/content/${index}.md`);
    const [problem] = describeRouteFileProblems(
      {
        fileByRoute: new Map(),
        missingFieldFiles: files,
        duplicateRoutes: [],
        skippedDirectories: [],
        truncated: false,
      },
      'route',
    );
    expect(problem!.message).toContain('missing in 12 file(s)');
    expect(problem!.message).toMatch(/src\/content\/9\.md and 2 more$/u);
  });
});

describe('selectAutomaticCandidate', () => {
  it('accepts a single candidate', () => {
    const only = candidate({});
    expect(selectAutomaticCandidate([only])).toBe(only);
  });

  it('refuses two candidates without a route-field match', () => {
    expect(
      selectAutomaticCandidate([
        candidate({ filePath: 'src/content/a.md' }),
        candidate({ filePath: 'src/content/b.md' }),
      ]),
    ).toBeUndefined();
  });

  it('prefers the one candidate in the route file and keeps its field path', () => {
    const own = candidate({
      filePath: 'src/content/b.md',
      sourcePath: 'frontmatter.eyebrow',
      confidence: 'exact',
      routeFieldMatch: true,
    });
    const selected = selectAutomaticCandidate([candidate({ filePath: 'src/content/a.md' }), own]);
    expect(selected).toBe(own);
    expect(selected?.sourcePath).toBe('frontmatter.eyebrow');
  });

  it('refuses two route-field matches in the same file', () => {
    expect(
      selectAutomaticCandidate([
        candidate({ sourcePath: 'frontmatter.a', routeFieldMatch: true }),
        candidate({ sourcePath: 'frontmatter.b', routeFieldMatch: true }),
      ]),
    ).toBeUndefined();
  });
});

describe('resolveSeoFilePath', () => {
  const index = {
    fileByRoute: new Map([['/guides/welcome', 'src/content/guides/welcome.md']]),
    missingFieldFiles: [],
    duplicateRoutes: [{ route: '/shared', files: ['src/content/a.md', 'src/content/b.md'] }],
    skippedDirectories: [],
    truncated: false,
  };

  it('targets the file that declares the route', () => {
    expect(resolveSeoFilePath(index, '/guides/welcome/', 'src/pages/guides/welcome.astro')).toEqual(
      { filePath: 'src/content/guides/welcome.md' },
    );
  });

  it('refuses a route claimed by several files', () => {
    expect(resolveSeoFilePath(index, '/shared/', 'src/pages/shared.astro')).toEqual({
      error: 'Route /shared is claimed by src/content/a.md, src/content/b.md.',
    });
  });

  it('keeps the requested file for a route without a declaring file', () => {
    expect(resolveSeoFilePath(index, '/about/', 'src/pages/about.astro')).toEqual({
      filePath: 'src/pages/about.astro',
    });
  });
});

describe('formatSourceCandidateLocation', () => {
  it('names the field path and the line', () => {
    expect(formatSourceCandidateLocation({ sourcePath: 'frontmatter.eyebrow', line: 3 })).toBe(
      'frontmatter.eyebrow · line 3',
    );
  });

  it('falls back to the literal label without a field path', () => {
    expect(formatSourceCandidateLocation({ line: 7 })).toBe('Literal rendered text · line 7');
  });

  it('keeps an offset path raw', () => {
    expect(formatSourceCandidateLocation({ sourcePath: 'markdown:body:120', line: 12 })).toBe(
      'markdown:body:120 · line 12',
    );
  });
});

describe('selectAutomaticCandidate with automaticMatch route-file', () => {
  const foreign = candidate({ filePath: 'src/content/a.md' });
  const own = candidate({ filePath: 'src/content/b.md', routeFieldMatch: true });

  it('refuses a single candidate outside the route file', () => {
    expect(selectAutomaticCandidate([foreign])).toBe(foreign);
    expect(selectAutomaticCandidate([foreign], 'route-file')).toBeUndefined();
  });

  it('accepts the one candidate in the route file', () => {
    expect(selectAutomaticCandidate([own], 'route-file')).toBe(own);
    expect(selectAutomaticCandidate([foreign, own], 'route-file')).toBe(own);
  });

  it('refuses two candidates in the route file and an empty list', () => {
    const second = candidate({ sourcePath: 'frontmatter.label', routeFieldMatch: true });
    expect(selectAutomaticCandidate([own, second], 'route-file')).toBeUndefined();
    expect(selectAutomaticCandidate([], 'route-file')).toBeUndefined();
  });
});

describe('selectSetupCandidate', () => {
  const likely = candidate({ filePath: 'src/content/a.md' });
  const other = candidate({ filePath: 'src/content/c.md' });
  const exact = candidate({ filePath: 'src/content/b.md', confidence: 'exact' });

  it('takes the single exact or the single candidate by default', () => {
    expect(selectSetupCandidate([likely, exact])).toBe(exact);
    expect(selectSetupCandidate([likely])).toBe(likely);
    expect(selectSetupCandidate([likely, other])).toBeUndefined();
    expect(selectSetupCandidate([exact, { ...exact, line: 9 }])).toBeUndefined();
    expect(selectSetupCandidate([])).toBeUndefined();
  });

  it('takes only the route file with route-file', () => {
    const own = { ...exact, routeFieldMatch: true };
    expect(selectSetupCandidate([likely], 'route-file')).toBeUndefined();
    expect(selectSetupCandidate([exact], 'route-file')).toBeUndefined();
    expect(selectSetupCandidate([own], 'route-file')).toBe(own);
    expect(selectSetupCandidate([likely, own], 'route-file')).toBe(own);
  });
});

describe('buildRouteFileIndex with .mdoc files', () => {
  const routeField = { field: 'route', directories: ['src/notes'] };
  const files = {
    'src/notes/release.mdoc': '---\nroute: /notes/release/\n---\n{% note %}\nText\n{% /note %}\n',
    'src/notes/draft.mdoc': '---\ntitle: Draft\n---\nText\n',
  };

  it('indexes the frontmatter route once .mdoc is allowed', async () => {
    const { root, src } = await project(files);
    const options = normalizeOptions({ routeField, allowedExtensions: ['.mdoc'] });
    const index = await buildRouteFileIndex(root, src, options);
    expect(findRouteFile(index, '/notes/release')).toBe('src/notes/release.mdoc');
    expect(index.missingFieldFiles).toEqual(['src/notes/draft.mdoc']);
  });

  it('does not read .mdoc files by default', async () => {
    const { root, src } = await project(files);
    const index = await buildRouteFileIndex(root, src, normalizeOptions({ routeField }));
    expect(index.fileByRoute.size).toBe(0);
    expect(index.missingFieldFiles).toEqual([]);
  });
});
