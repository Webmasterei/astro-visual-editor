import { describe, expect, it } from 'vitest';
import { type Document, parseDocument } from 'yaml';
import { normalizeOptions } from '../src/options.js';
import { applyChangeWithAdapter } from '../src/server/adapters/index.js';
import {
  rewriteYamlDocument,
  tryApplyYamlScalarEdits,
} from '../src/server/adapters/yaml-source.js';
import { SEO_FIELDS, type SeoValues } from '../src/shared/types.js';

// Flow lists without and flow mappings with inner spaces, even on one line: no
// single serializer setting reproduces both styles.
const mixedYaml = `title: Mixed flow styles
eyebrow: Field notes # shown above the title
nodes:
  - { id: start, kind: source }
edges:
  - { from: start, to: [end] }
points: [{ value: 60 }, { value: 40 }]
tags: [alpha, beta]
quoted: 'It''s here'
doubled: "Grüße aus München"
`;

const body = '\nA paragraph that stays as it is.\n';
const markdown = (yaml: string): string => `---\n${yaml}---\n${body}`;

function changedLines(before: string, after: string): Array<[string, string]> {
  const left = before.split('\n');
  const right = after.split('\n');
  expect(right).toHaveLength(left.length);
  return left
    .map((line, index): [string, string] => [line, right[index]!])
    .filter(([line, next]) => line !== next);
}

function readValue(source: string, path: Array<string | number>): unknown {
  const yaml = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(source)?.[1] ?? source;
  const document = parseDocument(yaml);
  expect(document.errors).toEqual([]);
  return document.getIn(path);
}

function applyText(
  source: string,
  sourcePath: string,
  oldText: string,
  newText: string,
  extension = '.md',
): Promise<string> {
  return applyChangeWithAdapter(
    source,
    extension,
    {
      id: 'change',
      kind: 'text',
      route: '/page/',
      filePath: `src/content/page${extension}`,
      selector: 'p',
      sourcePath,
      oldText,
      newText,
    },
    normalizeOptions(),
  );
}

describe('text edits in YAML keep every other line', () => {
  it('changes one frontmatter line next to mixed flow collections and keeps its comment', async () => {
    const source = markdown(mixedYaml);
    const next = await applyText(
      source,
      'frontmatter.eyebrow',
      'Field notes',
      'Field notes, edited',
    );
    expect(changedLines(source, next)).toEqual([
      [
        'eyebrow: Field notes # shown above the title',
        'eyebrow: Field notes, edited # shown above the title',
      ],
    ]);
  });

  it('changes a value inside a flow mapping without touching its spacing', async () => {
    const source = markdown(mixedYaml);
    const next = await applyText(source, 'frontmatter.nodes[0].kind', 'source', 'origin');
    expect(changedLines(source, next)).toEqual([
      ['  - { id: start, kind: source }', '  - { id: start, kind: origin }'],
    ]);
  });

  it('quotes a comma inside a flow list instead of adding an entry', async () => {
    const source = markdown(mixedYaml);
    const next = await applyText(source, 'frontmatter.tags[0]', 'alpha', 'a, b');
    expect(changedLines(source, next)).toEqual([['tags: [alpha, beta]', 'tags: ["a, b", beta]']]);
    expect(readValue(next, ['tags', 0])).toBe('a, b');
  });

  it.each(['true', '12', 'null', '', '~', '2024-01-31'])(
    'keeps %j a string instead of letting YAML change its type',
    async (newText) => {
      const source = markdown(mixedYaml);
      const next = await applyText(source, 'frontmatter.eyebrow', 'Field notes', newText);
      expect(changedLines(source, next)).toHaveLength(1);
      expect(next).toContain(' # shown above the title');
      expect(readValue(next, ['eyebrow'])).toBe(newText);
    },
  );

  it.each(['Notes: edited', 'Notes # edited', '- Notes', '"Notes"', "It's", 'Über uns – Größe'])(
    'writes %j so that it reads back unchanged',
    async (newText) => {
      const source = markdown(mixedYaml);
      const next = await applyText(source, 'frontmatter.eyebrow', 'Field notes', newText);
      expect(changedLines(source, next)).toHaveLength(1);
      expect(readValue(next, ['eyebrow'])).toBe(newText);
    },
  );

  it('escapes a line break inside a flow list', () => {
    const next = tryApplyYamlScalarEdits('tags: [alpha, beta]\n', [
      { path: ['tags', 0], value: 'one\ntwo' },
    ]);
    expect(next).toBe('tags: ["one\\ntwo", beta]\n');
  });

  it('keeps the quoting style of the value', async () => {
    const source = markdown(mixedYaml);
    const single = await applyText(source, 'frontmatter.quoted', "It's here", "It's there");
    expect(changedLines(source, single)).toEqual([
      ["quoted: 'It''s here'", "quoted: 'It''s there'"],
    ]);
    const double = await applyText(
      source,
      'frontmatter.doubled',
      'Grüße aus München',
      'Grüße aus Köln',
    );
    expect(changedLines(source, double)).toEqual([
      ['doubled: "Grüße aus München"', 'doubled: "Grüße aus Köln"'],
    ]);
  });

  it('keeps Windows line endings on every line', async () => {
    const source = markdown(mixedYaml).replaceAll('\n', '\r\n');
    const next = await applyText(source, 'frontmatter.eyebrow', 'Field notes', 'Edited');
    expect(changedLines(source, next)).toEqual([
      [
        'eyebrow: Field notes # shown above the title\r',
        'eyebrow: Edited # shown above the title\r',
      ],
    ]);
  });

  it.each(['\n', '\r\n'])('rewrites only the lines of a block scalar (%j)', async (eol) => {
    const before = ['title: Notes', 'tags: [alpha, beta]'].join(eol);
    const after = ['points: [{ value: 60 }]', 'last: end'].join(eol);
    const block = (text: string) => ['intro: |', `  ${text}`].join(eol);
    const source = [before, block('First line.'), after, ''].join(eol);
    const next = tryApplyYamlScalarEdits(source, [{ path: ['intro'], value: 'Other line.\n' }]);
    expect(next).toBe([before, block('Other line.'), after, ''].join(eol));
    expect(readValue(next!, ['intro'])).toBe('Other line.\n');
  });

  it('adds no blank line after a block scalar at the end of the frontmatter', async () => {
    const source = '---\ntags: [alpha]\nintro: |-\n  First line.\n---\nBody\n';
    const next = await applyText(source, 'frontmatter.intro', 'First line.', 'Other line.');
    expect(next).toBe('---\ntags: [alpha]\nintro: |-\n  Other line.\n---\nBody\n');
  });

  it('changes one line of a YAML file', async () => {
    const next = await applyText(mixedYaml, 'eyebrow', 'Field notes', 'Edited', '.yaml');
    expect(changedLines(mixedYaml, next)).toEqual([
      ['eyebrow: Field notes # shown above the title', 'eyebrow: Edited # shown above the title'],
    ]);
  });

  it('still refuses a value that changed before the commit', async () => {
    await expect(
      applyText(markdown(mixedYaml), 'frontmatter.eyebrow', 'Older notes', 'Edited'),
    ).rejects.toThrow('Frontmatter value changed before commit: frontmatter.eyebrow.');
    await expect(applyText(mixedYaml, 'eyebrow', 'Older notes', 'Edited', '.yaml')).rejects.toThrow(
      'YAML value changed before commit: eyebrow.',
    );
  });
});

describe('tryApplyYamlScalarEdits', () => {
  it('has nothing to replace for a missing key, an empty value or an alias', () => {
    expect(tryApplyYamlScalarEdits('title: A\n', [{ path: ['gone'], value: 'B' }])).toBeUndefined();
    expect(tryApplyYamlScalarEdits('title:\n', [{ path: ['title'], value: 'B' }])).toBeUndefined();
    expect(
      tryApplyYamlScalarEdits('base: &b Shared\ncopy: *b\n', [{ path: ['copy'], value: 'Own' }]),
    ).toBeUndefined();
  });

  it.each([
    ['a scalar', 'base: &b Shared\ncopy: *b\n', ['base']],
    ['a mapping', 'base: &b\n  label: Shared\ncopy: *b\n', ['base', 'label']],
  ])('refuses a value that an alias repeats elsewhere (%s)', (_name, source, path) => {
    expect(() => tryApplyYamlScalarEdits(source, [{ path, value: 'Own' }])).toThrow(
      `YAML value at ${path.join('.')} could not be written without changing other values or its type; the file is unchanged.`,
    );
  });
});

describe('rewriteYamlDocument', () => {
  const useOwnText = (document: Document) => document.setIn(['copy'], 'Own');

  it('rewrites a document that the serializer reproduces exactly', () => {
    expect(rewriteYamlDocument('base: &b Shared\ncopy: *b\n', useOwnText, 'a.yaml')).toBe(
      'base: &b Shared\ncopy: Own\n',
    );
  });

  it('keeps a missing final newline missing', () => {
    expect(rewriteYamlDocument('title: A', useOwnText, 'a.yaml')).toBe('title: A\ncopy: Own');
  });

  it('refuses when it would reformat a line the change does not own', () => {
    expect(() =>
      rewriteYamlDocument('base: &b Shared\ncopy: *b\ntags: [alpha]\n', useOwnText, 'a.yaml'),
    ).toThrow(
      'a.yaml cannot be rewritten without reformatting line 3, which this change does not touch. Edit the file directly.',
    );
  });
});

describe('SEO edits in frontmatter keep every other line', () => {
  function applySeo(
    source: string,
    before: Partial<SeoValues>,
    after: Partial<SeoValues>,
  ): Promise<string> {
    const empty = Object.fromEntries(SEO_FIELDS.map((field) => [field, ''])) as SeoValues;
    return applyChangeWithAdapter(
      source,
      '.md',
      {
        id: 'seo',
        kind: 'seo',
        route: '/page/',
        filePath: 'src/content/page.md',
        before: { ...empty, ...before },
        after: { ...empty, ...before, ...after },
      },
      normalizeOptions(),
    );
  }

  const compact = markdown('title: Title\ndescription: Short text\ntags: [alpha, beta]\n');
  const canonical = markdown('title: Title\ndescription: Short text\n');

  it('changes one line for one field and two for two', async () => {
    const before = { title: 'Title', description: 'Short text' };
    const one = await applySeo(compact, before, { title: 'New title' });
    expect(changedLines(compact, one)).toEqual([['title: Title', 'title: New title']]);
    const two = await applySeo(compact, before, {
      title: 'New title',
      description: 'Other: text',
    });
    expect(changedLines(compact, two)).toEqual([
      ['title: Title', 'title: New title'],
      ['description: Short text', 'description: "Other: text"'],
    ]);
  });

  it('adds and removes a field only where the rest can stay as it is', async () => {
    const added = await applySeo(canonical, {}, { ogTitle: 'Shared title' });
    expect(added).toBe(
      markdown('title: Title\ndescription: Short text\nopenGraph:\n  title: Shared title\n'),
    );
    const removed = await applySeo(canonical, { description: 'Short text' }, { description: '' });
    expect(removed).toBe(markdown('title: Title\n'));

    const refusal =
      'Markdown frontmatter cannot be rewritten without reformatting line 4, which this change does not touch. Edit the file directly.';
    await expect(applySeo(compact, {}, { ogTitle: 'Shared title' })).rejects.toThrow(refusal);
    await expect(
      applySeo(compact, { description: 'Short text' }, { description: '' }),
    ).rejects.toThrow(refusal);
  });

  it('still refuses a field that changed before the commit', async () => {
    await expect(applySeo(compact, { title: 'Older' }, { title: 'New' })).rejects.toThrow(
      'SEO frontmatter changed before commit: title.',
    );
  });
});
