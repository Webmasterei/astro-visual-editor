# Astro Visual Editor: Change Text, SEO & Drag & Drop Sections in the Front-End

![Astro Visual Editor by Opace: a source-aware front-end editor with a reviewable text, section and SEO change ledger](https://raw.githubusercontent.com/OpaceDigitalAgency/astro-visual-editor/main/.github/assets/astro-visual-editor-social-card.svg)

[![CI](https://github.com/OpaceDigitalAgency/astro-visual-editor/actions/workflows/ci.yml/badge.svg)](https://github.com/OpaceDigitalAgency/astro-visual-editor/actions/workflows/ci.yml)
[![Package](https://img.shields.io/badge/package-%40opacedev%2Fastro--visual--editor-cb3837.svg)](https://www.npmjs.com/package/@opacedev/astro-visual-editor)
[![MIT licensed](https://img.shields.io/badge/license-MIT-2f3337.svg)](https://github.com/OpaceDigitalAgency/astro-visual-editor/blob/main/LICENSE)
[![Astro integration](https://img.shields.io/badge/Astro-integration-ff5d01.svg)](https://docs.astro.build/en/guides/integrations/)

A development-only visual editor for Astro with text editing, SEO fields,
section templates, real drag-and-drop, a reviewable change ledger and validated
source transactions.

Beta 6 introduces zero-step editing — enable the editor on an unannotated
Astro page and unique literal text becomes editable immediately while safe
structural matches become live drag-reorderable sections — alongside a
Divi/Elementor-style editing model: a Page structure tree enumerating every
group, row, section and block with its lock state, a quiet rendered canvas
with one labelled toolbar per pointed-at element, double-click in-place text
editing, drag-and-drop with a landing-edge preview, JSON/YAML array
reordering, plain-language lock explanations, durable session restore and
full SEO field editing with per-field source capability checks. Published
through npm trusted GitHub OIDC with provenance.

It uses Astro's native Dev Toolbar and `astro:server:setup` communication. It
does not ship an editor client or write endpoint in production.

Built by [Opace Astro developers](https://opace.agency/services/web-design/astro-development/).

| Mode    | Included workflow                                                       |
| ------- | ----------------------------------------------------------------------- |
| Builder | Select rendered content or named sections and edit directly on canvas   |
| Page    | Edit title, description, keywords, canonical, Open Graph and robots     |
| Changes | Inspect mixed changes, undo/redo, save once and conflict-check restores |
| Locks   | Lock or unlock an element/section directly on the rendered page         |

## See it in action

Zero-setup editing on a completely plain Astro page — no data attributes, no
regions, no configuration — with sections auto-inferred and one selected:

![Zero-setup editing on a plain Astro page: auto-inferred sections with a selected section toolbar and inspector](https://raw.githubusercontent.com/OpaceDigitalAgency/astro-visual-editor/main/.github/assets/shot-zero-step.png)

The progressive-disclosure builder — quiet canvas at rest, one full toolbar
on the selected block, persistent lock chips on locked content:

![The visual builder with a selected block toolbar, a locked chip and the docked inspector](https://raw.githubusercontent.com/OpaceDigitalAgency/astro-visual-editor/main/.github/assets/shot-builder.png)

The Page structure navigator — every group, section, row and block,
Elementor-style, with click-to-select and drag or move-control reordering:

![The Page structure navigator tree showing nested groups, sections, rows and blocks with a selected paragraph highlighted on the canvas](https://raw.githubusercontent.com/OpaceDigitalAgency/astro-visual-editor/main/.github/assets/shot-navigator.png)

The SEO form with all seven fields capability-checked against their real
source, and the review tray where every change waits for one validated save:

![The SEO form with all seven fields prefilled from the page's real source values](https://raw.githubusercontent.com/OpaceDigitalAgency/astro-visual-editor/main/.github/assets/shot-seo.png)

![The review tray showing a queued text edit and a section reorder with before/after values](https://raw.githubusercontent.com/OpaceDigitalAgency/astro-visual-editor/main/.github/assets/shot-review.png)

The [repository demo](https://github.com/OpaceDigitalAgency/astro-visual-editor#try-the-repository-demo)
ships three fixtures: **Simple demo** (the annotated happy path), **Complex
sources** (layout, components, JSON and a Content Collection in one
multi-file batch) and **Plain (zero setup)** (an unannotated page edited
entirely by inference). The demo also bundles `@astrojs/sitemap` and real
head markup so SEO editing is proven against a conventional Astro site.

## How this compares

Most "Astro CMS" tools (Keystatic, Sitepins, Writenex, Sveltia, Sanity,
Netlify Visual Editor, TinaCMS) edit structured content records through a
separate admin UI or hosted studio, not `.astro` source. The closest actual
peer is [Stacki](https://github.com/flowtricks/stacki), a free open-source
desktop app that also edits Astro projects locally with no CMS backend, via
a component/props palette rather than click-any-text editing inside the Dev
Toolbar. Stacki already ships a style panel this package does not yet have —
see Roadmap below. Full comparison in the
[repository README](https://github.com/OpaceDigitalAgency/astro-visual-editor#how-this-compares).

**Is it a CMS?** No — there is no content store. It edits your existing
`.astro`, Markdown, JSON and YAML source files in place, reviewable as an
ordinary Git diff, and can coexist with any CMS. **Do I still need Sanity,
Netlify Visual Editor or TinaCMS?** Those provide hosted editing of
CMS-managed content for non-technical publishers; this edits the source
itself during local development. Many teams would use one of each. More
comparisons (Stacki, Keystatic, Sitepins, Decap, Sveltia) in the
[repository FAQ](https://github.com/OpaceDigitalAgency/astro-visual-editor#frequently-asked-comparisons).

## Roadmap and requests

Zero-step editing covers conventional Astro pages today. Planned for the
next betas, roughly in order:

- **Full design control** — Elementor/Divi-grade style editing rather than
  today's read-only Design tab. The nearest open-source peer already ships a
  style panel; closing this gap is the top priority.
- **Typed component insertion** — a form-driven way to add and configure a
  whole component instance from its typed props, alongside today's literal-
  text and structured-path editing.
- **Dynamic and collection routes** — inferring the owning content file for
  `[slug]` pages and Content Collections without any mapping.
- **Repeated-text disambiguation** — safe automatic resolution when the same
  string appears in several files (i18n locales, repeated CTAs).
- **Client islands** — mapping text rendered by React/Vue/Svelte islands back
  to their component source.
- **Light and dark mode** — theme switching for the editor panel, plus
  light/dark variants in the bundled demos and planned starter themes.
- **Structured data** — schema.org/JSON-LD editing alongside the existing SEO
  fields in the Page tab.
- **Live re-inference** — automatically re-running zero-step resolution when
  HMR introduces new content mid-session.
- **Images and assets** — replacing images from the canvas with source-safe
  asset handling.
- **Client-accessible deployed editing** — an authenticated, SSR-hosted mode
  writing through the Git provider API for non-technical editors, not just
  local `npm run dev`.

Want one of these sooner, or something we have not planned?

[![Request a change](https://img.shields.io/badge/Request%20a%20change-%E2%86%92-6c2eb9?style=for-the-badge)](https://github.com/OpaceDigitalAgency/astro-visual-editor/issues/new/choose)

Bug reports and questions are welcome in
[GitHub Issues](https://github.com/OpaceDigitalAgency/astro-visual-editor/issues);
[SUPPORT.md](https://github.com/OpaceDigitalAgency/astro-visual-editor/blob/main/SUPPORT.md)
lists every support route.

## Install

```bash
npx astro add @opacedev/astro-visual-editor
```

Astro 7.1.6's `astro add` command does not accept version or dist-tag suffixes.
To pin the public beta tag explicitly, install it manually and add the
integration to the config shown below:

```bash
npm install --save-dev @opacedev/astro-visual-editor@beta
```

```js
import { defineConfig } from 'astro/config';
import visualEditor from '@opacedev/astro-visual-editor';

export default defineConfig({
  integrations: [visualEditor()],
});
```

Run `astro dev`, open the Dev Toolbar and choose **Visual Editor**.

## Familiar visual-builder workflow

- **Builder content:** every discovered text boundary appears when the editor opens;
  click or focus (`Alt+Enter`) rendered text. Desktop selection
  stays outlined on the page and opens an element-named inspector with
  **Content**, **Design** and **Advanced** tabs. Typing previews and auto-queues
  locally after a short pause; there is no Queue button. Mobile retains a
  focused dialog.
- **Builder sections:** blue named groups and teal named section handles are
  active immediately. Persistent badges say **Editable**, **Locked** or
  **Protected**. Source-owned rows and blocks have their own neutral handles and
  persistent drag dots; click the dots to expose settings, lock/unlock, move
  and delete where the validated source region supports them. Add from templates
  in the inspector.
- **Page:** title, description, keywords, canonical, Open Graph and robots.
- **Changes:** compact mixed-change tray with individual removal, undo/redo,
  discard, idempotent save and conflict-protected restore. A rejected save keeps
  every local draft, explains the issue without raw selectors and can save the
  independently valid changes while retaining the failed item for correction.

The Content tab contains the source-safe editable value. Locked content shows a
clear state card instead of an editable-looking disabled field. Design reports the
actual rendered typography and spacing, but does not pretend it can write an
unresolved CSS/style owner. Advanced identifies the exact source file, field
and page selector and explains protected source ownership when needed.

The local unsaved set recovers through Astro HMR/navigation and stays isolated per browser
tab. The workbench collapses to compact Pick mode on desktop or mobile. Icon
controls provide visible hover/focus tooltips, and dialogs close with Cancel,
Escape or a backdrop click.

## Automatic and explicit source mapping

Unresolved rendered text remains source-protected. The underlying discovery
engine can search supported files with syntax-aware parsers and retains exact
file, line and structured-path candidates for advanced project tooling.
Repeated Astro literals receive separate stale-checked node locators, so the
editor never guesses from global text.

Explicit annotations remain useful when a project wants to publish its source
ownership directly:

Annotate the owning file and give important elements stable browser IDs:

```astro
<section data-astro-edit-file="src/components/Hero.astro">
  <h1 data-astro-edit-id="hero-title">Edit this heading</h1>
</section>
```

JSON, JSONC and YAML require an exact path:

```astro
<h1 data-astro-edit-file="src/data/home.json" data-astro-edit-path="hero.title">
  {home.hero.title}
</h1>
```

Explicit source annotations may also explain their provenance and identify
known shared routes. The editor displays that context before queueing an edit:

```astro
<h1
  data-astro-edit-file="src/data/home.json"
  data-astro-edit-path="hero.title"
  data-astro-edit-origin="a direct JSON import"
  data-astro-edit-shared-routes="/,/pricing"
>
  {home.hero.title}
</h1>
```

### Text with links or emphasis

A field whose value renders with markup, such as a link or bold text, puts
child elements inside the annotated element. Such an element stays protected by
default, because replacing all of its text would drop the markup. With
`allowSourceValueEditing: true`, an element that carries its own
`data-astro-edit-file` and `data-astro-edit-path` is edited as the field's
source value instead:

```astro
<p
  data-astro-edit-file="src/content/guides/intro.md"
  data-astro-edit-path="note"
  set:html={renderInlineMarkdown(entry.data.note)}
/>
```

Selecting the paragraph, or a link inside it, loads the value as written in the
file (for example `Read the [guide](/guides/) first.`) into the text box. The
page keeps showing the rendered text until the change is saved; Astro then
reloads it. Only the element's own annotation counts, not one on an ancestor,
and only text fields in Markdown/MDX/Markdoc frontmatter, JSON and YAML can be
read.
The server refuses a source-value change without the option, without a
structured field path, for Markdown body text and for `.astro` files.

### Markdoc (`.mdoc`)

Markdoc files are opt-in. Add `.mdoc` to `allowedExtensions`, together with the
other formats the project uses:

```js
visualEditor({
  allowedExtensions: ['.astro', '.md', '.mdoc', '.json', '.yaml'],
});
```

Frontmatter works as in Markdown: field paths, SEO fields, `routeField` and,
with `allowSourceValueEditing`, source values. In the body, only text outside
Markdoc markup can be edited, and only at the position the source search
confirmed. Tags and annotations (`{% ... %}`) with their attributes, code fences
and comments are never matched and never written; the server refuses a change
that touches them. It also refuses a new text that would create `{%` or `%}`.

A tag ends where the Markdoc parser ends it: at the first `%}` outside a quoted
string. The editor brings its own small scanner for this and has no dependency
on Markdoc. A code fence inside a block quote, or indented by more than three
spaces, is not recognised as one.

Selector and route mappings are also supported:

```js
visualEditor({
  selectorMappings: {
    '[data-site-header]': 'src/components/Header.astro',
  },
  fileMappings: {
    '/products/widget': 'src/pages/products/[slug].astro',
  },
});
```

### Route field preference

Content Collections often declare a page's public route in each entry's
frontmatter instead of its file name. `routeField` reads that field and, when a
rendered text has several exact candidates, prefers the single candidate in
the file that declares the current route. The field path (for example
`frontmatter.eyebrow`) is kept, so frontmatter values stay editable:

```js
visualEditor({
  routeField: {
    field: 'route', // frontmatter key, or root key of a JSON/YAML file; dotted paths allowed
    directories: ['src/content/guides'], // project-relative, inside srcDir
  },
});
```

The option is off by default and changes nothing until it is set. Unlike
`fileMappings`, it does not mark every element on the route as proven; it only
breaks a tie between exact candidates. Routes are compared after decoding
percent-encoding and ignoring a trailing slash.

Problems are reported in the dev-server log and never resolved by guessing:

- A file in one of the directories without a non-empty string at `field` is
  listed as a warning.
- A route claimed by two or more files is an error; that route gets no
  preference at all.
- A directory outside `srcDir` or missing on disk is skipped with a warning.

The SEO dialog follows the same field. On a page without
`data-astro-edit-seo-file` and without a proven route mapping, it edits the
SEO frontmatter of the file that declares the route instead of guessing
`src/pages/<route>.astro`. A route claimed by two files is refused with
`Route … is claimed by …`.

By default a text with a single candidate is also matched when that candidate
is in another file, such as a label in code that happens to equal a value of
another page. `automaticMatch: 'route-file'` limits automatic matching to the
file that declares the route:

```js
visualEditor({
  routeField: {
    field: 'route',
    directories: ['src/content/guides'],
    automaticMatch: 'route-file', // default: 'any-file'
  },
});
```

Texts from any other file then stay locked, including shared components and
values a page reads from another page's file. A route without a single file of
its own gets no automatic match at all. **Find source** in Editor Setup shows the
source dialog for such a text instead of assigning it directly. `fileMappings`,
source annotations and saved policy rules take precedence and work as before.
With `showDiscoveryReasons`, the lock hint names the page's own file.

Accepted trade-off: with `routeField`, a text that also appears in another
file (a shared component, a data file) is attributed to the route's own file
when it appears there exactly once. Save-time validation still re-reads and
re-verifies the chosen file before every write.

## Direct canvas locks

Ordinary editing has no separate permission setup screen. Hierarchy colours
identify groups, sections and content levels, while visible badges and
lock/shield controls identify **Editable**, **Locked** and **Protected** states.
Hover an element or section and click its lock icon, or use the same Lock/Unlock
action in the selected-item inspector. That single owner action is
server-validated and persisted to
`astro-visual-editor.policy.json` with expected-hash conflict protection.

Saved policy survives reloads and other checkouts because it is a normal
Git-reviewable project file. Allow rules never bypass explicit ignore markers,
unsafe nested markup, source attribution or adapter validation. Set
`editabilityRole: 'editor'` when a local user should apply policy without being
able to change it; network-exposed development servers cannot manage policy.

## Persistent section regions

Declared and saved section regions are active as soon as the editor opens.
Clicking a section opens its contextual Builder inspector automatically; its
toolbar exposes only operations the source adapter can safely perform. The
candidate supports contiguous Astro component/element children and complete
JSON/JSONC or YAML array items. Structured candidates must match rendered child
values in order. Source blocks and structured items are hash-checked before
every reorder; ambiguous structure stays protected.

Each mapped row or block region reorders only its own direct source-owned
children. A successful structural save resets the local baseline; a later
order-only source difference is rebased only when the same stable IDs remain.

Projects can still declare a region directly:

```astro
<div data-astro-edit-region="homepage" data-astro-edit-file="src/pages/index.astro">
  <section data-section="hero">...</section>
  <section data-section="services">...</section>
  <section data-section="proof">...</section>
</div>
```

Mapped or declared sections must resolve to contiguous direct source children
or a complete structured array with unique item identities. Existing sections
drag only within their region. Add before/after inserts validated templates for
Astro-backed regions; arbitrary page-wide and cross-region drops are not
supported.

Custom templates use `{{id}}`:

```js
visualEditor({
  sectionTemplates: [
    {
      id: 'callout',
      name: 'Callout',
      description: 'A highlighted action block.',
      markup: '<section data-section="{{id}}"><h2>Callout</h2></section>',
    },
  ],
});
```

## SEO owners

```astro
<html data-astro-edit-seo-file="src/pages/index.astro"></html>
```

Literal Astro head elements are updated/inserted and compiler-validated.
Markdown/MDX/Markdoc SEO updates use YAML frontmatter. Changing a value leaves
every other line as it is. Adding or removing a field rewrites the block and is
refused, with the line number, when that would reformat other lines.

When a route delegates its head to a layout, each editable field must be
exposed as a unique literal route prop: `title`, `description`, `keywords`,
`canonical`, `ogTitle`, `ogDescription` and `robots`. The adapter refuses a
missing, computed or ambiguous prop instead of guessing which shared layout
source should change.

## Safety

The integration rejects unsafe or unproven writes through:

- runtime message validation and byte/change limits;
- client/request addressing and idempotency receipts;
- project/source-root and symlink checks;
- allowed-extension and source-size limits;
- original source hashes and stale/conflict rejection;
- Astro compiler validation;
- structured JSONC/YAML property paths;
- atomic writes and best-effort batch rollback;
- reverts that refuse to overwrite newer changes;
- default refusal on network-exposed dev servers.

Always inspect the resulting Git diff.

## Options

```ts
interface AstroVisualEditorOptions {
  enabled?: boolean;
  editableSelectors?: string[];
  excludeSelectors?: string[];
  fileMappings?: Record<string, string>;
  selectorMappings?: Record<string, string>;
  allowedExtensions?: Array<
    '.astro' | '.md' | '.mdx' | '.mdoc' | '.json' | '.jsonc' | '.yaml' | '.yml'
  >; // all except .mdoc by default
  sectionTemplates?: SectionTemplate[];
  demoPages?: Array<{ id: string; label: string; path: string; description: string }>;
  maxChanges?: number;
  maxTextLength?: number;
  maxRequestBytes?: number;
  maxSourceFileBytes?: number;
  requestTimeoutMs?: number;
  receiptTtlMs?: number;
  historyLimit?: number;
  allowUnsafeSourceText?: boolean;
  allowRemoteDev?: boolean;
  editabilityRole?: 'owner' | 'editor';
  editabilityPolicyFile?: string;
  // off by default
  routeField?: {
    field: string;
    directories: string[];
    automaticMatch?: 'any-file' | 'route-file'; // any-file
  };
  seoFields?: Array<
    'title' | 'description' | 'keywords' | 'canonical' | 'ogTitle' | 'ogDescription' | 'robots'
  >; // all by default
  zeroStepTextLimit?: number; // 60, from 1 to 500
  markdownBodyMatch?: 'substring' | 'whole'; // substring by default
  showEditorSetup?: boolean; // false
  showDiscoveryReasons?: boolean; // false
  allowSourceValueEditing?: boolean; // false
}
```

`demoPages` is an optional local-demo route switcher. It is intended for test
fixtures and is not application navigation.

`seoFields` limits the SEO dialog to the listed fields. The other fields are
hidden and keep their value, and the server refuses a change to them. Without
the option all seven fields stay available.

`zeroStepTextLimit` sets how many unresolved texts of one page the automatic
first pass sends to the server (default 60, from 1 to 500). Texts beyond the
limit stay source-protected until they are confirmed in Editor Setup. A larger
limit sends a larger request, which still has to fit `maxRequestBytes`.

`markdownBodyMatch: 'whole'` lets a rendered text match Markdown body source
only as a complete value: a heading, a list item, a quote line, a paragraph
line between blank lines, a cell of a pipe table, a link text or a complete
emphasis or code span. A short label rendered from code (a breadcrumb such as
"Start") then no longer maps into a longer word or sentence of an unrelated
Markdown file. Under `whole`, the server refuses a pipe or a line break in the
new text of a table cell, because either would break the row. Cells are
recognised in rows that start with a pipe. The default `substring` keeps the
previous behaviour.

`showEditorSetup: true` shows the Editor Setup button again for a local owner
(`editabilityRole: 'owner'` on a loopback dev server). There, source-protected
texts can be searched and assigned to one of their candidates; the choice is
saved as a rule in `editabilityPolicyFile`. The source dialog names each
candidate's file and field path and preselects none; "Use selected source"
stays disabled until a candidate is chosen. Off by default, as before.

`showDiscoveryReasons: true` explains in the lock hint why the automatic source
search left a text protected: the text occurs several times (with the number of
occurrences and files), it lies beyond `zeroStepTextLimit`, it occurs in no
searched file, it occurs only inside a longer word or sentence of Markdown body
text under `markdownBodyMatch: 'whole'`, it occurs only inside Markdoc markup (a
tag, code fence or comment), or the search is still running or failed. A
`data-astro-edit-locked-reason` attribute and a matching `lockedAreaMessages`
entry take precedence over these reasons. Off by default; without it the server
answers and the editor reads as before.

`allowSourceValueEditing: true` edits an annotated text with nested markup as
the source value of its field (see "Text with links or emphasis"). Off by
default; without it such a text stays protected as before.

`allowUnsafeSourceText` and `allowRemoteDev` are expert escape hatches and are
both disabled by default.

## Current boundaries

- Local `astro dev` only; no authenticated production CMS.
- Exact rendered values can be discovered in Astro, Markdown/frontmatter,
  JSON/JSONC and YAML; ambiguous candidates require owner confirmation.
- Unstructured MDX body expressions are refused.
- In Markdoc files, tag attributes, code fences and comments are not editable.
- Section setup can map contiguous Astro children and complete JSON/JSONC or
  YAML arrays. Markdown body heading reordering and filtered, merged or
  transformed subsets are not inferred automatically.
- No arbitrary page-wide or cross-region section drops.
- Checksummed local receipt history survives a complete dev-server restart and
  refuses unsafe restore when the record or saved file no longer matches.
- If rendered output cannot be reversed to one validated source target, the
  editor refuses the write instead of guessing.

Documentation and support:

- [Product page](https://opace.agency/tools/astro/visual-editor/)
- [GitHub repository](https://github.com/OpaceDigitalAgency/astro-visual-editor)
- [Full configuration and source-mapping guide](https://github.com/OpaceDigitalAgency/astro-visual-editor#configuration)
- [Security model](https://github.com/OpaceDigitalAgency/astro-visual-editor/security/policy)
- [Contributing](https://github.com/OpaceDigitalAgency/astro-visual-editor/blob/main/CONTRIBUTING.md)
- [Security policy](https://github.com/OpaceDigitalAgency/astro-visual-editor/security/policy)

MIT © 2026 [Opace Digital Agency](https://opace.agency/services/web-design/).

Need help implementing Astro? Explore [Astro development](https://opace.agency/services/web-design/astro-development/),
[web design](https://opace.agency/services/web-design/) or [contact Opace](https://opace.agency/get-in-touch/).
