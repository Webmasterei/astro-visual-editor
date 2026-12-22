import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeOptions, type AstroVisualEditorOptions } from '../src/options.js';
import {
  applyChangeWithAdapter,
  describeSeoCapabilitiesWithAdapter,
  readFieldValueWithAdapter,
} from '../src/server/adapters/index.js';
import {
  findMarkdocMarkupRanges,
  maskMarkdocMarkup,
  overlapsMarkdocMarkup,
} from '../src/server/markdoc-body.js';
import { discoverSources } from '../src/server/source-discovery.js';
import type { SourceDiscoveryBatchResult, TextEditorChange } from '../src/shared/types.js';

/** The kind and the source text of every range, which reads better than offsets. */
function markup(body: string): Array<[string, string]> {
  return findMarkdocMarkupRanges(body).map(({ kind, start, end }) => [
    kind,
    body.slice(start, end),
  ]);
}

describe('findMarkdocMarkupRanges', () => {
  it('ends a tag at the first closing delimiter outside a string', () => {
    expect(markup('A {% note title="50 %} off" %} B')).toEqual([
      ['tag', '{% note title="50 %} off" %}'],
    ]);
  });

  it('keeps a string open across an escaped quote', () => {
    expect(markup('{% note title="say \\"%}\\" now" %} B')).toEqual([
      ['tag', '{% note title="say \\"%}\\" now" %}'],
    ]);
  });

  it('ends the shortest possible tag like the Markdoc parser does', () => {
    expect(markup('A {%} B %} C')).toEqual([['tag', '{%}']]);
  });

  it('spans a tag over several lines', () => {
    const tag = '{% note\n   title="One"\n   level=2 %}';
    expect(markup(`Before\n\n${tag}\nText\n`)).toEqual([['tag', tag]]);
  });

  it('finds closing and self-closing tags', () => {
    expect(markup('{% note %}\nText\n{% /note %}\n{% chart id="a" /%}\n')).toEqual([
      ['tag', '{% note %}'],
      ['tag', '{% /note %}'],
      ['tag', '{% chart id="a" /%}'],
    ]);
  });

  it('finds an annotation after a heading and a tag inside a paragraph', () => {
    expect(markup('## Setup {% #setup %}\n\nUse {% $name %} here.\n')).toEqual([
      ['tag', '{% #setup %}'],
      ['tag', '{% $name %}'],
    ]);
  });

  it('takes a code fence as one range, tags in its info line and content included', () => {
    const backticks = '```text {% label="Example" %}\n{% note %}\nWhat changed\n```';
    const tildes = '~~~~ {% label="B" %}\n~~~\n<!-- x -->\n~~~~';
    expect(markup(`Intro\n\n${backticks}\n\nBetween\n\n${tildes}\n\nAfter\n`)).toEqual([
      ['fence', backticks],
      ['fence', tildes],
    ]);
  });

  it('closes a fence only with the same character, long enough and alone on its line', () => {
    const fence = '````\n```\n~~~~\n```` not closed\n`````  ';
    expect(markup(`${fence}\nAfter`)).toEqual([['fence', fence]]);
  });

  it('reads a fence only at the start of a line and up to three spaces deep', () => {
    expect(markup('   ```\ncode\n  ```\nAfter')).toEqual([['fence', '   ```\ncode\n  ```']]);
    expect(markup('Text ``` more\n    ```\nAfter')).toEqual([]);
    // CommonMark: a backtick fence has no backtick in its info line.
    expect(markup('```inline``` code\nAfter')).toEqual([]);
  });

  it('runs an unclosed fence, tag or comment to the end of the body', () => {
    expect(markup('A\n```\ncode\n\nB\n')).toEqual([['fence', '```\ncode\n\nB\n']]);
    expect(markup('A {% note title="x %}\nB\n')).toEqual([['tag', '{% note title="x %}\nB\n']]);
    expect(markup('A <!-- open\nB\n')).toEqual([['comment', '<!-- open\nB\n']]);
  });

  it('finds comments and ignores a tag inside them', () => {
    expect(markup('A\n<!-- {% note -->\nB\n<!-- two\nlines -->')).toEqual([
      ['comment', '<!-- {% note -->'],
      ['comment', '<!-- two\nlines -->'],
    ]);
  });

  it('handles CRLF line endings', () => {
    expect(markup('A\r\n```js\r\ncode\r\n```\r\nB {% note %}\r\n')).toEqual([
      ['fence', '```js\r\ncode\r\n```'],
      ['tag', '{% note %}'],
    ]);
  });

  it('returns nothing for an empty body or plain text', () => {
    expect(findMarkdocMarkupRanges('')).toEqual([]);
    expect(findMarkdocMarkupRanges('50 % of {all} texts\n')).toEqual([]);
  });
});

describe('maskMarkdocMarkup', () => {
  it('keeps the length and every line break', () => {
    const body = 'Größe\r\n{% note\r\n title="ä" %}\r\n```\ncode\n```\nEnd';
    const masked = maskMarkdocMarkup(body, findMarkdocMarkupRanges(body));
    expect(masked).toHaveLength(body.length);
    for (let index = 0; index < body.length; index += 1) {
      const isLineBreak = body[index] === '\n' || body[index] === '\r';
      if (isLineBreak) expect(masked[index]).toBe(body[index]);
    }
    expect(masked.trim().split(/\s+/u)).toEqual(['Größe', 'End']);
  });

  it('keeps the length when a range holds characters outside the BMP', () => {
    const body = 'A {% note title="🙂" %} B';
    const masked = maskMarkdocMarkup(body, findMarkdocMarkupRanges(body));
    expect(masked).toHaveLength(body.length);
    expect(masked.indexOf('B')).toBe(body.indexOf('B'));
  });
});

describe('overlapsMarkdocMarkup', () => {
  it('counts shared characters only, not a touching edge', () => {
    const body = 'ab{% x %}cd';
    const ranges = findMarkdocMarkupRanges(body);
    expect(overlapsMarkdocMarkup(ranges, 0, 2)).toBe(false);
    expect(overlapsMarkdocMarkup(ranges, 0, 3)).toBe(true);
    expect(overlapsMarkdocMarkup(ranges, 4, 5)).toBe(true);
    expect(overlapsMarkdocMarkup(ranges, 8, 10)).toBe(true);
    expect(overlapsMarkdocMarkup(ranges, 9, 11)).toBe(false);
    expect(overlapsMarkdocMarkup([], 0, 5)).toBe(false);
  });
});

const releaseNotes = `---
title: Release notes
---

## What changed

The importer now keeps empty lines.

{% callout title="Before you upgrade" %}
Back up the settings file.
{% /callout %}

\`\`\`text {% label="Example" %}
What changed
\`\`\`

<!-- Before you upgrade -->
`;

describe('source discovery in .mdoc files', () => {
  const markdocOptions: AstroVisualEditorOptions = {
    allowedExtensions: ['.md', '.mdoc'],
    markdownBodyMatch: 'whole',
  };

  async function search(
    texts: string[],
    options: AstroVisualEditorOptions,
    source = releaseNotes,
  ): Promise<{ results: SourceDiscoveryBatchResult[]; searchedFiles?: number }> {
    const root = await mkdtemp(join(tmpdir(), 'ave-markdoc-'));
    await mkdir(join(root, 'src', 'notes'), { recursive: true });
    await writeFile(join(root, 'src', 'notes', 'release.mdoc'), source);
    const response = await discoverSources(
      root,
      join(root, 'src'),
      {
        clientId: 'client',
        requestId: 'request',
        route: '/release/',
        selector: 'p',
        text: '',
        batch: texts.map((text) => ({ selector: text, text })),
      },
      normalizeOptions(options),
    );
    expect(response.success).toBe(true);
    return { results: response.results!, searchedFiles: response.searchedFiles };
  }

  it('finds a frontmatter field by its path', async () => {
    const { results } = await search(['Release notes'], markdocOptions);
    expect(results[0]!.candidates).toMatchObject([
      {
        filePath: 'src/notes/release.mdoc',
        sourcePath: 'frontmatter.title',
        format: 'markdown',
        line: 2,
      },
    ]);
  });

  it('maps a paragraph to its offset in the file', async () => {
    const text = 'The importer now keeps empty lines.';
    const { results } = await search([text], markdocOptions);
    expect(results[0]!.candidates).toHaveLength(1);
    const { sourcePath, line, reason } = results[0]!.candidates[0]!;
    expect(sourcePath).toBe(`markdown:body:${releaseNotes.indexOf(text)}`);
    expect(line).toBe(7);
    expect(reason).toContain('Exact Markdoc body text.');
  });

  it('finds a heading once although a code fence repeats it', async () => {
    for (const markdownBodyMatch of ['whole', 'substring'] as const) {
      const { results } = await search(['What changed'], { ...markdocOptions, markdownBodyMatch });
      expect(results[0]!.candidates.map((candidate) => candidate.line)).toEqual([5]);
    }
  });

  it('takes a paragraph between tag lines as a whole value', async () => {
    const { results } = await search(['Back up the settings file.'], markdocOptions);
    expect(results[0]!.candidates.map((candidate) => candidate.line)).toEqual([10]);
  });

  it('takes a heading before its annotation as a whole value', async () => {
    const { results } = await search(['Setup'], markdocOptions, '## Setup {% #setup %}\n');
    expect(results[0]!.candidates.map((candidate) => candidate.sourcePath)).toEqual([
      'markdown:body:3',
    ]);
  });

  it('never matches a text inside markup and counts it only with showDiscoveryReasons', async () => {
    for (const markdownBodyMatch of ['whole', 'substring'] as const) {
      const options = { ...markdocOptions, markdownBodyMatch };
      const silent = await search(['Before you upgrade'], options);
      expect(silent.results).toEqual([{ selector: 'Before you upgrade', candidates: [] }]);

      const explained = await search(['Before you upgrade', 'Release notes'], {
        ...options,
        showDiscoveryReasons: true,
      });
      expect(explained.results[0]).toMatchObject({ candidates: [], markupMatchCount: 2 });
      expect(explained.results[1]).not.toHaveProperty('markupMatchCount');
    }
  });

  it('counts a part of a sentence as partial, not as markup', async () => {
    const { results } = await search(['importer'], {
      ...markdocOptions,
      showDiscoveryReasons: true,
    });
    expect(results[0]).toMatchObject({ candidates: [], partialMatchCount: 1 });
    expect(results[0]).not.toHaveProperty('markupMatchCount');
  });

  it('does not search .mdoc files by default', async () => {
    const { results, searchedFiles } = await search(['Release notes'], {});
    expect(results[0]!.candidates).toEqual([]);
    expect(searchedFiles).toBe(0);
  });
});

describe('writing .mdoc files', () => {
  const linkedValue = '[Link](/x/) and **bold**';
  const source = releaseNotes.replace(
    'title: Release notes\n',
    `title: Release notes\ndescription: What is new\nnote: '${linkedValue}'\n`,
  );
  const paragraph = 'The importer now keeps empty lines.';

  function textChange(overrides: Partial<TextEditorChange>): TextEditorChange {
    return {
      kind: 'text',
      id: 'change',
      route: '/release/',
      filePath: 'src/notes/release.mdoc',
      selector: 'p',
      oldText: paragraph,
      newText: 'The importer keeps every line.',
      ...overrides,
    };
  }

  const apply = (
    change: TextEditorChange,
    text = source,
    options: AstroVisualEditorOptions = {},
  ): Promise<string> => applyChangeWithAdapter(text, '.mdoc', change, normalizeOptions(options));

  function changedLines(before: string, after: string): Array<[string, string]> {
    const left = before.split('\n');
    const right = after.split('\n');
    expect(right).toHaveLength(left.length);
    return left
      .map((line, index): [string, string] => [line, right[index]!])
      .filter(([line, next]) => line !== next);
  }

  it('writes only the line of a frontmatter field', async () => {
    const saved = await apply(
      textChange({
        sourcePath: 'frontmatter.title',
        oldText: 'Release notes',
        newText: 'Release news',
      }),
    );
    expect(changedLines(source, saved)).toEqual([['title: Release notes', 'title: Release news']]);
  });

  it('writes only the line of a paragraph at its confirmed offset', async () => {
    const saved = await apply(
      textChange({ sourcePath: `markdown:body:${source.indexOf(paragraph)}` }),
    );
    expect(changedLines(source, saved)).toEqual([[paragraph, 'The importer keeps every line.']]);
  });

  it('writes the heading, not the same text in the code fence', async () => {
    const saved = await apply(
      textChange({
        sourcePath: `markdown:body:${source.indexOf('What changed')}`,
        oldText: 'What changed',
        newText: 'What is new',
      }),
    );
    expect(changedLines(source, saved)).toEqual([['## What changed', '## What is new']]);
  });

  it('refuses an offset inside a tag, a code fence or a comment', async () => {
    const offsets: Array<[string, number]> = [
      ['Before you upgrade', source.indexOf('Before you upgrade')],
      ['What changed', source.lastIndexOf('What changed')],
      ['Before you upgrade', source.lastIndexOf('Before you upgrade')],
    ];
    for (const [oldText, offset] of offsets) {
      const line = source.slice(0, offset).split('\n').length;
      await expect(
        apply(textChange({ sourcePath: `markdown:body:${offset}`, oldText })),
      ).rejects.toThrow(
        `The text at src/notes/release.mdoc line ${line} is inside Markdoc markup (a tag, code fence or comment) and cannot be edited here.`,
      );
    }
  });

  it('refuses tag delimiters in the new text, also when they form with a neighbour', async () => {
    const sourcePath = `markdown:body:${source.indexOf(paragraph)}`;
    for (const newText of ['A {% note %} B', 'A {% B', 'A %} B']) {
      await expect(apply(textChange({ sourcePath, newText }))).rejects.toThrow(
        'Markdoc tag delimiters ({% and %}) are not allowed in edited text (src/notes/release.mdoc).',
      );
    }
    await expect(
      apply(
        textChange({ sourcePath: 'markdown:body:1', oldText: 'Text', newText: '% Text' }),
        '{Text\n',
      ),
    ).rejects.toThrow('Markdoc tag delimiters');
  });

  it('needs a confirmed source mapping', async () => {
    await expect(apply(textChange({}))).rejects.toThrow(
      'Markdoc body edits need a confirmed source mapping (src/notes/release.mdoc). Run source discovery again.',
    );
  });

  it('refuses a stale or invalid offset', async () => {
    const offset = source.indexOf(paragraph);
    for (const value of [offset + 1, 0, source.length + 10, -4, 'x']) {
      await expect(apply(textChange({ sourcePath: `markdown:body:${value}` }))).rejects.toThrow(
        'mapping is stale',
      );
    }
  });

  it('refuses a body offset that points into the frontmatter, even when the text matches', async () => {
    const offset = source.indexOf('What is new');
    await expect(
      apply(textChange({ sourcePath: `markdown:body:${offset}`, oldText: 'What is new' })),
    ).rejects.toThrow('mapping is stale');
  });

  it('applies two body changes of one file one after the other', async () => {
    const callout = 'Back up the settings file.';
    const lower = textChange({
      sourcePath: `markdown:body:${source.indexOf(callout)}`,
      oldText: callout,
      newText: 'Back up all of the settings files.',
    });
    const upper = textChange({ sourcePath: `markdown:body:${source.indexOf(paragraph)}` });
    // The transaction manager applies the changes of a file bottom-up.
    const saved = await apply(upper, await apply(lower));
    expect(changedLines(source, saved)).toEqual([
      [paragraph, 'The importer keeps every line.'],
      [callout, 'Back up all of the settings files.'],
    ]);
  });

  it('reads and writes the SEO fields of the frontmatter', async () => {
    const fields = await describeSeoCapabilitiesWithAdapter(
      source,
      '.mdoc',
      'src/notes/release.mdoc',
    );
    expect(fields.title).toEqual({ editable: true, value: 'Release notes' });
    const before = {
      title: 'Release notes',
      description: 'What is new',
      keywords: '',
      canonical: '',
      ogTitle: '',
      ogDescription: '',
      robots: '',
    };
    const saved = await applyChangeWithAdapter(
      source,
      '.mdoc',
      {
        kind: 'seo',
        id: 'seo',
        route: '/release/',
        filePath: 'src/notes/release.mdoc',
        before,
        after: { ...before, description: 'All changes' },
      },
      normalizeOptions(),
    );
    expect(changedLines(source, saved)).toEqual([
      ['description: What is new', 'description: All changes'],
    ]);
  });

  it('reads and writes a frontmatter field as its source value', async () => {
    expect(readFieldValueWithAdapter(source, '.mdoc', 'note')).toBe(linkedValue);
    const change = textChange({
      sourcePath: 'note',
      oldText: linkedValue,
      newText: '[Link](/x/) and **strong**',
      valueFormat: 'source',
    });
    const enabled = { allowSourceValueEditing: true };
    expect(changedLines(source, await apply(change, source, enabled))).toEqual([
      [`note: '${linkedValue}'`, "note: '[Link](/x/) and **strong**'"],
    ]);
    await expect(apply(change)).rejects.toThrow('Source value edits are not enabled');
    await expect(
      apply({ ...change, sourcePath: 'markdown:body:9' }, source, enabled),
    ).rejects.toThrow('need a structured data-astro-edit-path');
  });
});
