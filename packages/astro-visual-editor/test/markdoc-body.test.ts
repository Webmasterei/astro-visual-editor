import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeOptions, type AstroVisualEditorOptions } from '../src/options.js';
import {
  findMarkdocMarkupRanges,
  maskMarkdocMarkup,
  overlapsMarkdocMarkup,
} from '../src/server/markdoc-body.js';
import { discoverSources } from '../src/server/source-discovery.js';
import type { SourceDiscoveryBatchResult } from '../src/shared/types.js';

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
