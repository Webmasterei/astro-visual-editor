import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeOptions, type AstroVisualEditorOptions } from '../src/options.js';
import { applyChangeWithAdapter } from '../src/server/adapters/index.js';
import { isMarkdownTableCell } from '../src/server/markdown-table.js';
import { discoverSources } from '../src/server/source-discovery.js';
import type { TextEditorChange } from '../src/shared/types.js';

const table = `Intro

| Setting | Default |
|---|:---:|
| Retries | 3 |
| Timeout | 30 seconds |
| Mode | fast \\| safe |
| Note | no closing pipe
`;

function isCell(body: string, text: string, from = 0): boolean {
  const start = body.indexOf(text, from);
  expect(start).toBeGreaterThanOrEqual(0);
  return isMarkdownTableCell(body, start, start + text.length);
}

describe('isMarkdownTableCell', () => {
  it('accepts whole header and body cells', () => {
    for (const text of ['Setting', 'Default', 'Retries', '3', '30 seconds']) {
      expect(isCell(table, text), text).toBe(true);
    }
  });

  it('refuses a part of a cell and a text across two cells', () => {
    for (const text of ['30', 'seconds', 'Time', 'Retries | 3', '| Retries |']) {
      expect(isCell(table, text), text).toBe(false);
    }
  });

  it('refuses the delimiter row', () => {
    expect(isCell(table, '---')).toBe(false);
    expect(isCell(table, ':---:')).toBe(false);
  });

  it('refuses a line with pipes that belongs to no table', () => {
    expect(isCell('| Not | a table |\n', 'Not')).toBe(false);
    expect(isCell('| Not | a table |\n| Row | two |\n', 'two')).toBe(false);
    expect(isCell('Text\n\n---\n\n| Not | a table |\n', 'Not')).toBe(false);
    expect(isCell('A | b\n---|---\nc | d\n', 'd')).toBe(false);
  });

  it('treats an escaped pipe as text of its cell', () => {
    expect(isCell(table, 'fast \\| safe')).toBe(true);
    expect(isCell(table, 'safe')).toBe(false);
    expect(isCell(table, 'fast')).toBe(false);
  });

  it('accepts the last cell of a row without a closing pipe', () => {
    expect(isCell(table, 'no closing pipe')).toBe(true);
  });

  it('handles CRLF, an indented table and a table at the start or end of the body', () => {
    expect(isCell(table.replaceAll('\n', '\r\n'), '30 seconds')).toBe(true);
    expect(isCell('  | A | B |\n  | --- | --- |\n  | c | d |', 'A')).toBe(true);
    expect(isCell('| A | B |\n| --- | --- |\n| c | d |', 'd')).toBe(true);
    expect(isCell('    | A | B |\n    | --- | --- |\n', 'A')).toBe(false);
  });
});

describe('source discovery for table cells', () => {
  async function search(
    text: string,
    options: AstroVisualEditorOptions,
    file = 'notes.md',
    source = table,
  ): Promise<Array<string | undefined>> {
    const root = await mkdtemp(join(tmpdir(), 'ave-table-'));
    await mkdir(join(root, 'src'), { recursive: true });
    await writeFile(join(root, 'src', file), source);
    const response = await discoverSources(
      root,
      join(root, 'src'),
      { clientId: 'client', requestId: 'request', route: '/', selector: 'td', text },
      normalizeOptions(options),
    );
    expect(response.success).toBe(true);
    return response.candidates!.map((candidate) => candidate.sourcePath);
  }

  it("takes a cell as a whole value under markdownBodyMatch 'whole'", async () => {
    const options = { markdownBodyMatch: 'whole' } as const;
    expect(await search('30 seconds', options)).toEqual([
      `markdown:body:${table.indexOf('30 seconds')}`,
    ]);
    // "3" also starts "30 seconds", which is only a part of that cell.
    expect(await search('3', options)).toEqual([`markdown:body:${table.indexOf('3')}`]);
    expect(await search('seconds', options)).toEqual([]);
  });

  it('matches as before with substring', async () => {
    expect(await search('seconds', {})).toHaveLength(1);
    expect(await search('3', {})).toHaveLength(2);
  });

  it('takes a cell of a table directly below a Markdoc tag', async () => {
    const source = '{% wide %}\n| A | B |\n|---|---|\n| c | d |\n{% /wide %}\n';
    expect(
      await search(
        'd',
        { markdownBodyMatch: 'whole', allowedExtensions: ['.mdoc'] },
        'notes.mdoc',
        source,
      ),
    ).toEqual([`markdown:body:${source.indexOf('d |\n{')}`]);
  });
});

describe('writing table cells', () => {
  const whole = { markdownBodyMatch: 'whole' } as const;
  const pipeError = 'A Markdown table cell cannot contain a pipe (|) or a line break';

  function save(
    source: string,
    oldText: string,
    newText: string,
    options: AstroVisualEditorOptions,
    extension = '.md',
  ): Promise<string> {
    const change: TextEditorChange = {
      kind: 'text',
      id: 'change',
      route: '/',
      filePath: `src/notes${extension}`,
      sourcePath: `markdown:body:${source.indexOf(oldText)}`,
      selector: 'td',
      oldText,
      newText,
    };
    return applyChangeWithAdapter(source, extension, change, normalizeOptions(options));
  }

  it('writes only the cell', async () => {
    expect(await save(table, '30 seconds', '45 seconds', whole)).toBe(
      table.replace('| 30 seconds |', '| 45 seconds |'),
    );
  });

  it('refuses a pipe or a line break in a cell', async () => {
    const withFrontmatter = `---\ntitle: T\n---\n\n${table}`;
    for (const source of [table, withFrontmatter]) {
      for (const newText of ['a | b', 'a \\| b', 'a\nb', 'a\rb']) {
        await expect(save(source, '30 seconds', newText, whole)).rejects.toThrow(
          `${pipeError} (src/notes.md).`,
        );
      }
    }
  });

  it('refuses a trailing backslash that would escape the pipe after the cell', async () => {
    const compact = '|A|B|\n|---|---|\n|c|d|\n';
    await expect(save(compact, 'c', 'c\\', whole)).rejects.toThrow('cannot end with a backslash');
    expect(await save(table, '30 seconds', 'C:\\', whole)).toContain('| C:\\ |');
  });

  it('refuses it in a Markdoc table directly below a tag', async () => {
    const source = '{% wide %}\n| A | B |\n|---|---|\n| c | x9 |\n{% /wide %}\n';
    await expect(save(source, 'x9', 'a | b', whole, '.mdoc')).rejects.toThrow(pipeError);
  });

  it('leaves other body text and the substring mode as they were', async () => {
    expect(await save(table, 'Intro', 'A | B', whole)).toContain('A | B\n\n| Setting');
    expect(await save(table, '30 seconds', 'a | b', {})).toContain('| a | b |');
  });
});
