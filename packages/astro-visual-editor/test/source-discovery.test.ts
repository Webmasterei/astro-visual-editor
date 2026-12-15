import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeOptions } from '../src/options.js';
import { applyAstroSections, applyAstroText } from '../src/server/adapters/astro.js';
import { applyMarkdownText } from '../src/server/adapters/markdown.js';
import { applyJsonSections, applyYamlSections } from '../src/server/adapters/structured.js';
import { buildRouteFileIndex } from '../src/server/route-files.js';
import { discoverSectionRegions, discoverSources } from '../src/server/source-discovery.js';
import type { SectionRegionCandidate } from '../src/shared/types.js';

describe('syntax-aware source discovery', () => {
  it('finds repeated Astro literals as separate safe mapped nodes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ave-discovery-'));
    const sourceRoot = join(root, 'src');
    await mkdir(join(sourceRoot, 'pages'), { recursive: true });
    const source = '<main><p>Repeated value</p><aside><p>Repeated value</p></aside></main>\n';
    await writeFile(join(sourceRoot, 'pages', 'index.astro'), source);

    const response = await discoverSources(
      root,
      sourceRoot,
      {
        clientId: 'client',
        requestId: 'request',
        route: '/',
        selector: 'main > p',
        text: 'Repeated value',
        hintedFilePath: 'src/pages/index.astro',
      },
      normalizeOptions(),
    );

    expect(response.success).toBe(true);
    expect(response.candidates).toHaveLength(2);
    expect(response.candidates?.every((candidate) => candidate.confidence === 'exact')).toBe(true);
    const selected = response.candidates![1]!;
    const edited = await applyAstroText(source, {
      kind: 'text',
      id: 'edit',
      route: '/',
      filePath: selected.filePath,
      sourcePath: selected.sourcePath,
      selector: 'aside > p',
      oldText: 'Repeated value',
      newText: 'Only the second value',
    });
    expect(edited).toContain('<p>Repeated value</p>');
    expect(edited).toContain('<aside><p>Only the second value</p></aside>');
  });

  it('keeps discovered section fingerprints aligned with multiline Astro closing tags', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ave-discovery-'));
    const sourceRoot = join(root, 'src');
    await mkdir(join(sourceRoot, 'pages'), { recursive: true });
    const source = `<section>
  <p>Summary</p>
  <button type="button">Action</button
  >
</section>\n`;
    await writeFile(join(sourceRoot, 'pages', 'index.astro'), source);

    const response = await discoverSectionRegions(
      root,
      sourceRoot,
      {
        clientId: 'client',
        requestId: 'request',
        route: '/',
        selector: 'section',
        itemCount: 2,
        itemTags: ['p', 'button'],
        hintedFilePath: 'src/pages/index.astro',
      },
      normalizeOptions(),
    );
    const candidate = response.candidates?.find(
      (item) => item.sourcePath === 'astro:children:element:section:0',
    );
    expect(candidate).toBeDefined();

    const edited = await applyAstroSections(
      source,
      {
        kind: 'sections',
        id: 'reorder',
        route: '/',
        filePath: 'src/pages/index.astro',
        regionId: 'content',
        sourcePath: candidate!.sourcePath,
        before: candidate!.items,
        after: [...candidate!.items].reverse(),
      },
      [],
    );

    expect(edited.indexOf('<button')).toBeLessThan(edited.indexOf('<p>'));
    expect(edited).toContain('</button\n  >');
  });

  it('discovers JSON, YAML and Markdown frontmatter paths without regex guessing', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ave-discovery-'));
    const sourceRoot = join(root, 'src');
    await mkdir(join(sourceRoot, 'data'), { recursive: true });
    await mkdir(join(sourceRoot, 'content'), { recursive: true });
    await writeFile(
      join(sourceRoot, 'data', 'content.json'),
      '{"cards":[{"title":"Exact value"}]}\n',
    );
    await writeFile(join(sourceRoot, 'data', 'content.yaml'), 'hero:\n  title: Exact value\n');
    await writeFile(
      join(sourceRoot, 'content', 'page.md'),
      '---\ntitle: Exact value\n---\n\nExact value\n',
    );

    const response = await discoverSources(
      root,
      sourceRoot,
      {
        clientId: 'client',
        requestId: 'request',
        route: '/page',
        selector: 'h1',
        text: 'Exact value',
      },
      normalizeOptions(),
    );

    expect(response.candidates?.map((candidate) => candidate.sourcePath)).toEqual(
      expect.arrayContaining([
        'cards[0].title',
        'hero.title',
        'frontmatter.title',
        expect.stringMatching(/^markdown:body:\d+$/u),
      ]),
    );
  });

  it('refuses a stale confirmed Markdown range', () => {
    expect(() =>
      applyMarkdownText('Changed before save', {
        kind: 'text',
        id: 'edit',
        route: '/',
        filePath: 'src/content/page.md',
        sourcePath: 'markdown:body:0',
        oldText: 'Original',
        newText: 'Replacement',
      }),
    ).toThrow(/stale/u);
  });

  it('discovers and safely reorders unannotated Astro component children', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ave-sections-'));
    const sourceRoot = join(root, 'src');
    await mkdir(join(sourceRoot, 'pages'), { recursive: true });
    const source = `---
import Hero from '../components/Hero.astro';
import Proof from '../components/Proof.astro';
---
<Layout>
  <Hero />
  <p>Direct copy</p>
  <Proof />
</Layout>
`;
    await writeFile(join(sourceRoot, 'pages', 'index.astro'), source);
    const discovery = await discoverSectionRegions(
      root,
      sourceRoot,
      {
        clientId: 'client',
        requestId: 'request',
        route: '/',
        selector: 'main',
        itemCount: 3,
        hintedFilePath: 'src/pages/index.astro',
      },
      normalizeOptions(),
    );
    const candidate = discovery.candidates?.find((item) => item.sourcePath.includes(':Layout:'));
    expect(candidate).toBeDefined();
    expect(candidate).toMatchObject({
      containerTag: 'Layout',
      itemTags: ['Hero', 'p', 'Proof'],
    });
    const before = candidate!.items;
    const result = await applyAstroSections(
      source,
      {
        kind: 'sections',
        id: 'sections',
        route: '/',
        filePath: candidate!.filePath,
        regionId: 'home-sections',
        sourcePath: candidate!.sourcePath,
        before,
        after: [before[2]!, before[0]!, before[1]!],
      },
      [],
    );
    expect(result.indexOf('<Proof />')).toBeLessThan(result.indexOf('<Hero />'));
    expect(result.indexOf('<Hero />')).toBeLessThan(result.indexOf('<p>Direct copy</p>'));
  });

  it('discovers and safely reorders JSON and YAML arrays by complete item identity', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ave-structured-sections-'));
    const sourceRoot = join(root, 'src');
    await mkdir(join(sourceRoot, 'data'), { recursive: true });
    const json = '{"faqs":[{"id":"one","question":"First"},{"id":"two","question":"Second"}]}\n';
    const yaml = 'faqs:\n  - id: one\n    question: First\n  - id: two\n    question: Second\n';
    await writeFile(join(sourceRoot, 'data', 'faqs.json'), json);
    await writeFile(join(sourceRoot, 'data', 'faqs.yaml'), yaml);
    const discovery = await discoverSectionRegions(
      root,
      sourceRoot,
      {
        clientId: 'client',
        requestId: 'request',
        route: '/faq',
        selector: '.faqs',
        itemCount: 2,
      },
      normalizeOptions(),
    );
    const jsonCandidate = discovery.candidates?.find((item) => item.filePath.endsWith('.json'));
    const yamlCandidate = discovery.candidates?.find((item) => item.filePath.endsWith('.yaml'));
    expect(jsonCandidate).toBeDefined();
    expect(yamlCandidate).toBeDefined();
    expect(jsonCandidate).toMatchObject({ containerTag: 'data', itemTags: [] });
    const change = (candidate: SectionRegionCandidate) => ({
      kind: 'sections' as const,
      id: 'sections',
      route: '/faq',
      filePath: candidate.filePath,
      regionId: 'faqs',
      sourcePath: candidate.sourcePath,
      before: candidate.items,
      after: [candidate.items[1]!, candidate.items[0]!],
    });
    expect(JSON.parse(applyJsonSections(json, change(jsonCandidate!))).faqs[0].id).toBe('two');
    expect(applyYamlSections(yaml, change(yamlCandidate!))).toMatch(/- id: two[\s\S]*- id: one/u);
  });

  it('prefers the route-field file and keeps its field path only when an index is passed', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ave-discovery-'));
    const sourceRoot = join(root, 'src');
    await mkdir(join(sourceRoot, 'content', 'guides'), { recursive: true });
    await writeFile(
      join(sourceRoot, 'content', 'guides', 'welcome.md'),
      '---\nroute: /guides/welcome/\neyebrow: Field guide\n---\n',
    );
    await writeFile(
      join(sourceRoot, 'content', 'guides', 'second.md'),
      '---\nroute: /guides/second/\neyebrow: Field guide\n---\n',
    );
    const request = {
      clientId: 'client',
      requestId: 'request',
      route: '/guides/welcome',
      selector: 'p.eyebrow',
      text: 'Field guide',
    };
    const plainOptions = normalizeOptions();
    const without = await discoverSources(root, sourceRoot, request, plainOptions);
    expect(without.candidates).toHaveLength(2);
    expect(without.candidates?.every((candidate) => candidate.confidence === 'likely')).toBe(true);
    expect(without.candidates?.some((candidate) => 'routeFieldMatch' in candidate)).toBe(false);

    const options = normalizeOptions({
      routeField: { field: 'route', directories: ['src/content/guides'] },
    });
    // The option alone changes nothing: the preference needs the built index.
    expect(await discoverSources(root, sourceRoot, request, options)).toEqual(without);

    const index = await buildRouteFileIndex(root, sourceRoot, options);
    const withIndex = await discoverSources(root, sourceRoot, request, options, index);
    const [first, second] = withIndex.candidates!;
    expect(first).toMatchObject({
      filePath: 'src/content/guides/welcome.md',
      sourcePath: 'frontmatter.eyebrow',
      confidence: 'exact',
      routeFieldMatch: true,
    });
    expect(first!.reason).toContain('Matches the route field of this page.');
    expect(second).toMatchObject({
      filePath: 'src/content/guides/second.md',
      sourcePath: 'frontmatter.eyebrow',
      confidence: 'likely',
    });
    expect(second).not.toHaveProperty('routeFieldMatch');
  });

  it('matches Markdown body text only as a whole value with markdownBodyMatch: whole', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ave-discovery-'));
    const sourceRoot = join(root, 'src');
    await mkdir(join(sourceRoot, 'content'), { recursive: true });
    await writeFile(
      join(sourceRoot, 'content', 'notes.md'),
      [
        '---',
        'title: Notes',
        '---',
        '',
        '## Greetings from Munich',
        '',
        'A paragraph with a link to the [Homepage](/).',
        '',
        'A standalone paragraph.',
        '',
        '- First item',
        '- Second item',
        '',
        '**Important** details follow here.',
        '',
        'A wrapped paragraph that continues',
        'on the next line.',
        '',
        'Back to the Home of the notes.',
        '',
      ].join('\n'),
    );
    const search = async (text: string, markdownBodyMatch?: 'substring' | 'whole') =>
      (
        await discoverSources(
          root,
          sourceRoot,
          { clientId: 'client', requestId: 'request', route: '/notes', selector: 'p', text },
          normalizeOptions(markdownBodyMatch ? { markdownBodyMatch } : {}),
        )
      ).candidates ?? [];

    // Default: any occurrence in the body counts, even inside a word.
    expect(await search('Home')).toHaveLength(2);
    expect(await search('on the next line.')).toHaveLength(1);

    expect(await search('Home', 'whole')).toHaveLength(0);
    expect(await search('Homepage', 'whole')).toHaveLength(1);
    expect(await search('Greetings from Munich', 'whole')).toHaveLength(1);
    expect(await search('A standalone paragraph.', 'whole')).toHaveLength(1);
    expect(await search('Second item', 'whole')).toHaveLength(1);
    expect(await search('Important', 'whole')).toHaveLength(1);
    expect(await search('on the next line.', 'whole')).toHaveLength(0);
    expect(await search('details follow', 'whole')).toHaveLength(0);
    // Frontmatter values are whole values already and stay unaffected.
    expect((await search('Notes', 'whole')).map((candidate) => candidate.sourcePath)).toEqual([
      'frontmatter.title',
    ]);
  });
});

describe('discovery counts for the reasons', () => {
  async function batch(
    files: Record<string, string>,
    texts: Array<{ selector: string; text: string }>,
    options: Parameters<typeof normalizeOptions>[0] = {},
  ) {
    const root = await mkdtemp(join(tmpdir(), 'ave-reasons-'));
    const sourceRoot = join(root, 'src');
    await mkdir(sourceRoot, { recursive: true });
    for (const [name, contents] of Object.entries(files))
      await writeFile(join(sourceRoot, name), contents);
    return discoverSources(
      root,
      sourceRoot,
      {
        clientId: 'client',
        requestId: 'request',
        route: '/',
        selector: '',
        text: '',
        batch: texts,
      },
      normalizeOptions(options),
    );
  }

  it('keeps the batch result as it was without the option', async () => {
    const response = await batch({ 'a.json': '{"label":"Twice"}' }, [
      { selector: 'p', text: 'Twice' },
    ]);
    expect(response.results).toEqual([
      { selector: 'p', candidates: [expect.objectContaining({ filePath: 'src/a.json' })] },
    ]);
    expect(Object.keys(response.results![0]!).sort()).toEqual(['candidates', 'selector']);
  });

  it('counts all candidates and files before the cut of 20', async () => {
    const files: Record<string, string> = {};
    const entries = (count: number) =>
      JSON.stringify(
        Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, 'Same'])),
      );
    files['a.json'] = entries(10);
    files['b.json'] = entries(10);
    files['c.json'] = entries(2);
    const response = await batch(files, [{ selector: 'p', text: 'Same' }], {
      showDiscoveryReasons: true,
    });
    const result = response.results![0]!;
    expect(result.candidates).toHaveLength(20);
    expect(result.candidateCount).toBe(22);
    expect(result.fileCount).toBe(3);
    expect(result.partialMatchCount).toBe(0);
  });

  it('counts Markdown body occurrences rejected by markdownBodyMatch whole', async () => {
    const response = await batch(
      { 'notes.md': '---\ntitle: Notes\n---\n\nBack to the Homepage soon.\n' },
      [{ selector: 'p', text: 'Home' }],
      { showDiscoveryReasons: true, markdownBodyMatch: 'whole' },
    );
    const result = response.results![0]!;
    expect(result.candidates).toHaveLength(0);
    expect(result.partialMatchCount).toBe(1);
  });
});

describe('route file in the batch answer', () => {
  async function routeFileAnswer(
    route: string,
    automaticMatch?: 'any-file' | 'route-file',
  ): Promise<Awaited<ReturnType<typeof discoverSources>>> {
    const root = await mkdtemp(join(tmpdir(), 'ave-route-answer-'));
    const sourceRoot = join(root, 'src');
    await mkdir(join(sourceRoot, 'content'), { recursive: true });
    await writeFile(
      join(sourceRoot, 'content', 'own.md'),
      '---\nroute: /own/\ntitle: Own title\n---\n',
    );
    const options = normalizeOptions({
      routeField: {
        field: 'route',
        directories: ['src/content'],
        ...(automaticMatch ? { automaticMatch } : {}),
      },
    });
    return discoverSources(
      root,
      sourceRoot,
      {
        clientId: 'client',
        requestId: 'request',
        route,
        selector: '',
        text: '',
        batch: [{ selector: 'h1', text: 'Own title' }],
      },
      options,
      await buildRouteFileIndex(root, sourceRoot, options),
    );
  }

  it('names the route file with automaticMatch route-file', async () => {
    const answer = await routeFileAnswer('/own/', 'route-file');
    expect(answer.routeFile).toBe('src/content/own.md');
    expect(answer.results![0]!.candidates[0]).toMatchObject({ routeFieldMatch: true });
  });

  it('answers null for a route without a file', async () => {
    const answer = await routeFileAnswer('/other/', 'route-file');
    expect(answer.routeFile).toBeNull();
    expect(answer.results![0]!.candidates).toHaveLength(1);
  });

  it('leaves the answer as it was without route-file', async () => {
    expect(await routeFileAnswer('/own/')).not.toHaveProperty('routeFile');
    expect(await routeFileAnswer('/own/', 'any-file')).not.toHaveProperty('routeFile');
  });
});
