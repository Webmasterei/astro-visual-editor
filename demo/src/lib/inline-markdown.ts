// Only for the demo: renders the inline Markdown of a frontmatter field
// (links and bold text), so a field value carries markup on the page the way a
// site's own field renderer would. Not a general Markdown renderer.

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderInlineMarkdown(source: string): string {
  return escapeHtml(source)
    .replace(/\*\*([^*]+)\*\*/gu, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(((?:\/|https:\/\/)[^)\s]*)\)/gu, '<a href="$2">$1</a>');
}
