// Only for the demo: renders the few Markdoc constructs that
// src/markdoc/release-notes.mdoc uses (headings, paragraphs, one callout tag,
// a pipe table, a code fence, a comment). Not a Markdoc implementation; a real
// site renders its .mdoc files with a Markdoc integration.

// Same as in inline-markdown.ts.
function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function tableCells(row: string): string[] {
  return row
    .trim()
    .replace(/^\||\|$/gu, '')
    .split('|')
    .map((cell) => escapeHtml(cell.trim()));
}

function renderTable(rows: string[]): string {
  const [header = '', , ...bodyRows] = rows;
  const head = tableCells(header).map((cell) => `<th scope="col">${cell}</th>`);
  const body = bodyRows.map((row) => {
    const [first, ...rest] = tableCells(row);
    return `<tr><th scope="row">${first}</th>${rest.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
  });
  return `<table><thead><tr>${head.join('')}</tr></thead><tbody>${body.join('')}</tbody></table>`;
}

export function renderMarkdocSubset(body: string): string {
  const lines = body.split(/\r?\n/u);
  const html: string[] = [];
  let index = 0;
  /** Takes lines from the current one on as long as they match. */
  const takeWhile = (matches: (line: string) => boolean): string[] => {
    const start = index;
    while (index < lines.length && matches(lines[index]!)) index += 1;
    return lines.slice(start, index);
  };
  while (index < lines.length) {
    const line = lines[index]!;
    const calloutTitle = line.match(/^\{% callout title="([^"]*)" %\}$/u)?.[1];
    if (line.startsWith('|')) {
      html.push(renderTable(takeWhile((row) => row.startsWith('|'))));
      continue;
    }
    index += 1;
    if (line.startsWith('```')) {
      const code = takeWhile((codeLine) => !codeLine.startsWith('```'));
      html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      index += 1;
    } else if (calloutTitle !== undefined) {
      html.push(`<aside class="callout"><p class="callout-title">${escapeHtml(calloutTitle)}</p>`);
    } else if (line === '{% /callout %}') html.push('</aside>');
    else if (line.startsWith('## ')) html.push(`<h2>${escapeHtml(line.slice(3))}</h2>`);
    else if (line.trim() && !line.startsWith('<!--')) html.push(`<p>${escapeHtml(line)}</p>`);
  }
  return html.join('\n');
}
