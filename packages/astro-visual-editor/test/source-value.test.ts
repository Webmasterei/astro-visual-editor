import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeOptions, type NormalizedOptions } from '../src/options.js';
import { applyChangeWithAdapter, readFieldValueWithAdapter } from '../src/server/adapters/index.js';
import { readMarkdownFieldValue } from '../src/server/adapters/markdown.js';
import { readJsonFieldValue, readYamlFieldValue } from '../src/server/adapters/structured.js';
import { findOwnSourceField, isSourceValueTarget } from '../src/client/source-resolver.js';
import { readSourceValue } from '../src/server/source-value.js';
import { parseSaveRequest, parseSourceValueRequest } from '../src/shared/protocol.js';
import type { TextEditorChange } from '../src/shared/types.js';

// A value whose page rendering contains a link and emphasis: the editor can
// only change it as the text written in the source file.
const linked = 'Read the [welcome guide](/guides/welcome/) before you **start**.';

const frontmatterSource = `---
title: Linked note
note: '${linked}'
count: 12
draft: true
empty: null
tags:
  - first
  - '[Second](/second/) item'
group:
  label: Grüße aus München
---

Body text with a [link](/body/).
`;

const yamlSource = `note: '${linked}'
count: 12
items:
  - first
  - '**Second** item'
group:
  label: Grüße
`;

const jsonSource = `{
  "note": "Read the [welcome guide](/guides/welcome/) first",
  "count": 12,
  "items": ["first", "**Second** item"],
  "group": { "label": "Grüße" }
}
`;

function changedLines(before: string, after: string): Array<[string, string]> {
  const left = before.split('\n');
  const right = after.split('\n');
  expect(right).toHaveLength(left.length);
  return left
    .map((line, index): [string, string] => [line, right[index]!])
    .filter(([line, next]) => line !== next);
}

function sourceChange(overrides: Partial<TextEditorChange> = {}): TextEditorChange {
  return {
    id: 'change',
    kind: 'text',
    route: '/guides/linked-note/',
    filePath: 'src/content/guides/linked-note.md',
    selector: 'p.note',
    sourcePath: 'note',
    oldText: linked,
    newText: linked,
    valueFormat: 'source',
    ...overrides,
  };
}

const enabled = (): NormalizedOptions => normalizeOptions({ allowSourceValueEditing: true });

describe('readMarkdownFieldValue', () => {
  it('returns the written value of a frontmatter field, with or without the prefix', () => {
    expect(readMarkdownFieldValue(frontmatterSource, 'note')).toBe(linked);
    expect(readMarkdownFieldValue(frontmatterSource, 'frontmatter.note')).toBe(linked);
  });

  it('reads list items by bracket and dot index', () => {
    expect(readMarkdownFieldValue(frontmatterSource, 'tags[1]')).toBe('[Second](/second/) item');
    expect(readMarkdownFieldValue(frontmatterSource, 'frontmatter.tags.1')).toBe(
      '[Second](/second/) item',
    );
  });

  it('keeps umlauts', () => {
    expect(readMarkdownFieldValue(frontmatterSource, 'group.label')).toBe('Grüße aus München');
  });

  it('refuses values that are not a single text', () => {
    for (const path of ['count', 'draft', 'empty', 'tags', 'group']) {
      expect(() => readMarkdownFieldValue(frontmatterSource, path)).toThrow(
        `Frontmatter field ${path} is not a single text value.`,
      );
    }
  });

  it('refuses a missing field', () => {
    expect(() => readMarkdownFieldValue(frontmatterSource, 'missing')).toThrow(
      'Frontmatter field missing was not found.',
    );
  });

  it('refuses a Markdown body path', () => {
    expect(() => readMarkdownFieldValue(frontmatterSource, 'markdown:body:3')).toThrow(
      'Source values can only be read from frontmatter fields (markdown:body:3).',
    );
  });
});

describe('readYamlFieldValue and readJsonFieldValue', () => {
  it('read text values and list items', () => {
    expect(readYamlFieldValue(yamlSource, 'note')).toBe(linked);
    expect(readYamlFieldValue(yamlSource, 'items[1]')).toBe('**Second** item');
    expect(readYamlFieldValue(yamlSource, 'group.label')).toBe('Grüße');
    expect(readJsonFieldValue(jsonSource, 'note')).toBe(
      'Read the [welcome guide](/guides/welcome/) first',
    );
    expect(readJsonFieldValue(jsonSource, 'items.1')).toBe('**Second** item');
    expect(readJsonFieldValue(jsonSource, 'group.label')).toBe('Grüße');
  });

  it('refuse values that are not text', () => {
    expect(() => readYamlFieldValue(yamlSource, 'count')).toThrow(
      'YAML field count is not a single text value.',
    );
    expect(() => readYamlFieldValue(yamlSource, 'items')).toThrow('is not a single text value');
    expect(() => readJsonFieldValue(jsonSource, 'count')).toThrow(
      'JSON field count is not a single text value.',
    );
    expect(() => readJsonFieldValue(jsonSource, 'group')).toThrow('is not a single text value');
  });

  it('refuse missing fields', () => {
    expect(() => readYamlFieldValue(yamlSource, 'missing')).toThrow(
      'YAML field missing was not found.',
    );
    expect(() => readJsonFieldValue(jsonSource, 'items.5')).toThrow(
      'JSON field items.5 was not found.',
    );
  });
});

describe('readFieldValueWithAdapter', () => {
  it('dispatches by extension', () => {
    expect(readFieldValueWithAdapter(frontmatterSource, '.md', 'note')).toBe(linked);
    expect(readFieldValueWithAdapter(frontmatterSource, '.mdx', 'note')).toBe(linked);
    expect(readFieldValueWithAdapter(yamlSource, '.yml', 'note')).toBe(linked);
    expect(readFieldValueWithAdapter(jsonSource, '.jsonc', 'items[1]')).toBe('**Second** item');
  });

  it('refuses Astro files', () => {
    expect(() => readFieldValueWithAdapter('<p>x</p>', '.astro', 'x')).toThrow(
      'Source values are not supported for .astro files.',
    );
  });
});

describe('readSourceValue', () => {
  async function project(): Promise<{ root: string; src: string }> {
    const root = await mkdtemp(join(tmpdir(), 'ave-source-value-'));
    const src = join(root, 'src');
    await mkdir(join(src, 'content'), { recursive: true });
    await writeFile(join(src, 'content', 'note.md'), frontmatterSource);
    await writeFile(join(src, 'content', 'data.json'), jsonSource);
    await writeFile(join(root, 'outside.md'), frontmatterSource);
    return { root, src };
  }

  const request = (filePath: string, sourcePath = 'note') => ({
    clientId: 'tab-1',
    requestId: 'request-1',
    filePath,
    sourcePath,
  });

  it('answers with the field value from the file', async () => {
    const { root, src } = await project();
    await expect(
      readSourceValue(root, src, request('src/content/note.md'), enabled()),
    ).resolves.toEqual({
      clientId: 'tab-1',
      requestId: 'request-1',
      success: true,
      filePath: 'src/content/note.md',
      sourcePath: 'note',
      value: linked,
    });
  });

  it('refuses a file outside the source directory', async () => {
    const { root, src } = await project();
    const response = await readSourceValue(root, src, request('outside.md'), enabled());
    expect(response.success).toBe(false);
    expect(response.error).toContain('outside the configured source directory');
  });

  it('refuses an extension the options do not allow', async () => {
    const { root, src } = await project();
    const response = await readSourceValue(
      root,
      src,
      request('src/content/data.json'),
      normalizeOptions({ allowSourceValueEditing: true, allowedExtensions: ['.md'] }),
    );
    expect(response.success).toBe(false);
    expect(response.error).toContain('File extension is not editable: .json');
  });

  it('reports a field that is not text', async () => {
    const { root, src } = await project();
    const response = await readSourceValue(
      root,
      src,
      request('src/content/note.md', 'count'),
      enabled(),
    );
    expect(response).toMatchObject({
      success: false,
      error: 'Frontmatter field count is not a single text value.',
    });
  });
});

describe('source value protocol', () => {
  it('accepts a bounded source value request', () => {
    const valid = {
      clientId: 'tab-1',
      requestId: 'request-1',
      filePath: 'src/a.md',
      sourcePath: 'note',
    };
    expect(parseSourceValueRequest(valid)).toEqual(valid);
  });

  it('refuses a request without a field path or file', () => {
    expect(() =>
      parseSourceValueRequest({ clientId: 'tab-1', requestId: 'r', filePath: 'src/a.md' }),
    ).toThrow('Source value request failed runtime validation.');
    expect(() =>
      parseSourceValueRequest({
        clientId: 'tab-1',
        requestId: 'r',
        filePath: '',
        sourcePath: 'note',
      }),
    ).toThrow('Source value request failed runtime validation.');
  });

  it('accepts the source value format on text changes and nothing else', () => {
    const request = (valueFormat: unknown) => ({
      clientId: 'tab-1',
      requestId: 'request-1',
      changes: [{ ...sourceChange(), valueFormat }],
    });
    expect(parseSaveRequest(request('source'), 10, 10_000).changes[0]).toMatchObject({
      valueFormat: 'source',
    });
    expect(parseSaveRequest(request('rendered'), 10, 10_000).changes).toHaveLength(1);
    expect(() => parseSaveRequest(request('html'), 10, 10_000)).toThrow('validation');
  });
});

describe('writing a source value', () => {
  const markdown = `---
title: Linked note
note: 'Read [the guide](/a/) first: now'
tags:
  - first
---

Body.
`;

  it('is refused without allowSourceValueEditing', async () => {
    await expect(
      applyChangeWithAdapter(markdown, '.md', sourceChange(), normalizeOptions()),
    ).rejects.toThrow('Source value edits are not enabled (allowSourceValueEditing).');
  });

  it('is refused without a structured field path', async () => {
    for (const sourcePath of [undefined, 'markdown:body:0']) {
      await expect(
        applyChangeWithAdapter(markdown, '.md', sourceChange({ sourcePath }), enabled()),
      ).rejects.toThrow(
        'Source value edits need a structured data-astro-edit-path (src/content/guides/linked-note.md).',
      );
    }
  });

  it('is refused for Astro files', async () => {
    await expect(
      applyChangeWithAdapter(
        '<p>Read [the guide](/a/)</p>',
        '.astro',
        sourceChange({ filePath: 'src/pages/a.astro' }),
        enabled(),
      ),
    ).rejects.toThrow('Source value edits are not supported for .astro files.');
  });

  it('changes only the line of the field and keeps quotes and the link', async () => {
    const oldText = 'Read [the guide](/a/) first: now';
    expect(readMarkdownFieldValue(markdown, 'note')).toBe(oldText);
    const next = await applyChangeWithAdapter(
      markdown,
      '.md',
      sourceChange({ oldText, newText: 'Read [the guide](/a/) first: today' }),
      enabled(),
    );
    expect(changedLines(markdown, next)).toEqual([
      ["note: 'Read [the guide](/a/) first: now'", "note: 'Read [the guide](/a/) first: today'"],
    ]);
  });
});

describe('client helpers for source values', () => {
  const own = { astroEditFile: ' src/content/note.md ', astroEditPath: ' note ' };

  it('reads the field an element declares itself', () => {
    expect(findOwnSourceField(own)).toEqual({
      filePath: 'src/content/note.md',
      sourcePath: 'note',
    });
    expect(findOwnSourceField({ astroEditFile: 'src/content/note.md' })).toBeUndefined();
    expect(findOwnSourceField({ ...own, astroVeGeneratedRegion: 'true' })).toBeUndefined();
  });

  it('edits an element as a source value only with the option, its own field and nested markup', () => {
    expect(isSourceValueTarget(own, 2, true)).toBe(true);
    expect(isSourceValueTarget(own, 0, true)).toBe(false);
    expect(isSourceValueTarget(own, 2, false)).toBe(false);
    expect(isSourceValueTarget({ astroEditFile: 'src/content/note.md' }, 2, true)).toBe(false);
  });
});
