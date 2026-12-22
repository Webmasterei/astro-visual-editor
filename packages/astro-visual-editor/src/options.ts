import type {
  ClientEditorConfig,
  DemoPage,
  EditableFileExtension,
  LockedAreaMessage,
  RouteFieldAutomaticMatch,
  SectionTemplate,
  SeoField,
} from './shared/types.js';
import { SEO_FIELDS } from './shared/types.js';

/** Maps a page route to the content file whose frontmatter or root key declares it. */
export interface RouteFieldOption {
  /** Frontmatter key (Markdown/MDX) or root key (JSON/YAML) holding the page route; dotted paths allowed. */
  field: string;
  /** Project-relative directories inside srcDir whose files own a route. */
  directories: string[];
  /**
   * `any-file` (default) matches a text with a single candidate to any file;
   * `route-file` matches only texts from the file that declares the route.
   */
  automaticMatch?: RouteFieldAutomaticMatch;
}

export interface AstroVisualEditorOptions {
  enabled?: boolean;
  editableSelectors?: string[];
  excludeSelectors?: string[];
  fileMappings?: Record<string, string>;
  selectorMappings?: Record<string, string>;
  /**
   * Source files the editor may read and write. `.mdoc` (Markdoc) is opt-in:
   * frontmatter as in Markdown; body text outside tags, code fences and comments.
   */
  allowedExtensions?: EditableFileExtension[];
  sectionTemplates?: SectionTemplate[];
  /** Optional local routes exposed as a compact switcher for a project's test fixture. */
  demoPages?: DemoPage[];
  /** Plain-language explanations shown on content the editor cannot edit. */
  lockedAreaMessages?: LockedAreaMessage[];
  maxChanges?: number;
  maxTextLength?: number;
  maxRequestBytes?: number;
  maxSourceFileBytes?: number;
  requestTimeoutMs?: number;
  receiptTtlMs?: number;
  historyLimit?: number;
  /** Allows <, >, { and } in replacement text. Disabled by default. */
  allowUnsafeSourceText?: boolean;
  /** Source writes are refused on non-loopback dev servers unless explicitly enabled. */
  allowRemoteDev?: boolean;
  /** Local setup capability. Remote dev servers can never manage editability policy. */
  editabilityRole?: 'owner' | 'editor';
  /** Project-relative, Git-reviewable editability policy manifest. */
  editabilityPolicyFile?: string;
  /**
   * Opt-in: prefer the source file whose `field` equals the current route when
   * a text has several exact candidates. The field path is kept. Off by default.
   */
  routeField?: RouteFieldOption;
  /** SEO fields the dialog offers and the server accepts. Default: all seven. */
  seoFields?: SeoField[];
  /** Texts resolved per zero-step pass on one page (1–500). Default 60. */
  zeroStepTextLimit?: number;
  /**
   * How a rendered text may match Markdown body source. `substring` (default)
   * accepts any occurrence; `whole` only a complete paragraph, heading, list
   * item, table cell, link text or emphasis span, never part of a word or sentence.
   */
  markdownBodyMatch?: 'substring' | 'whole';
  /**
   * Shows the Editor Setup button to a local owner, so ambiguous texts can be
   * assigned to a source and saved as policy rules. Hidden by default.
   */
  showEditorSetup?: boolean;
  /**
   * Explains in the lock hint why the automatic source search left a text
   * protected. Off by default.
   */
  showDiscoveryReasons?: boolean;
  /**
   * Opt-in: an element with its own data-astro-edit-file and
   * data-astro-edit-path that contains links or other markup is edited as the
   * field's source value in a text box. Off by default.
   */
  allowSourceValueEditing?: boolean;
}

export interface NormalizedOptions {
  enabled: boolean;
  editableSelectors: string[];
  excludeSelectors: string[];
  fileMappings: Record<string, string>;
  selectorMappings: Record<string, string>;
  allowedExtensions: EditableFileExtension[];
  sectionTemplates: SectionTemplate[];
  demoPages: DemoPage[];
  lockedAreaMessages: LockedAreaMessage[];
  maxChanges: number;
  maxTextLength: number;
  maxRequestBytes: number;
  maxSourceFileBytes: number;
  requestTimeoutMs: number;
  receiptTtlMs: number;
  historyLimit: number;
  allowUnsafeSourceText: boolean;
  allowRemoteDev: boolean;
  editabilityRole: 'owner' | 'editor';
  editabilityPolicyFile: string;
  /** Undefined means the route-field preference is off. */
  routeField: RouteFieldOption | undefined;
  seoFields: SeoField[];
  zeroStepTextLimit: number;
  markdownBodyMatch: 'substring' | 'whole';
  showEditorSetup: boolean;
  showDiscoveryReasons: boolean;
  allowSourceValueEditing: boolean;
}

const defaultTemplates: SectionTemplate[] = [
  {
    id: 'hero',
    name: 'Hero',
    description: 'A focused heading, introduction and primary action.',
    markup: `<section data-section="{{id}}" class="ave-hero">
  <p class="ave-kicker">New section</p>
  <h2>Introduce the next important idea</h2>
  <p>Explain the value clearly, then edit this copy directly in the Builder.</p>
  <a href="#">Primary action</a>
</section>`,
  },
  {
    id: 'features',
    name: 'Features',
    description: 'A heading followed by three compact feature cards.',
    markup: `<section data-section="{{id}}" class="ave-features">
  <h2>What makes this different</h2>
  <div class="ave-feature-grid">
    <article><h3>Feature one</h3><p>Describe the first benefit.</p></article>
    <article><h3>Feature two</h3><p>Describe the second benefit.</p></article>
    <article><h3>Feature three</h3><p>Describe the third benefit.</p></article>
  </div>
</section>`,
  },
  {
    id: 'text',
    name: 'Text',
    description: 'A simple long-form content section.',
    markup: `<section data-section="{{id}}" class="ave-text">
  <h2>Section heading</h2>
  <p>This is a simple content section. Select this paragraph to edit it.</p>
</section>`,
  },
];

const defaults: NormalizedOptions = {
  enabled: true,
  editableSelectors: [
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'p',
    'li',
    'blockquote',
    'figcaption',
    'button',
    'a',
    'label',
    'td',
    'th',
    'strong',
    'em',
    'small',
    '[data-astro-editable]',
  ],
  excludeSelectors: [
    'pre',
    'code',
    'script',
    'style',
    'textarea',
    'input',
    '[contenteditable="true"]',
    '[data-astro-edit-ignore]',
    '[data-astro-ve-ui]',
  ],
  fileMappings: {},
  selectorMappings: {},
  allowedExtensions: ['.astro', '.md', '.mdx', '.json', '.jsonc', '.yaml', '.yml'],
  sectionTemplates: defaultTemplates,
  demoPages: [],
  lockedAreaMessages: [],
  maxChanges: 100,
  maxTextLength: 10_000,
  maxRequestBytes: 1_000_000,
  maxSourceFileBytes: 5_000_000,
  requestTimeoutMs: 15_000,
  // A day, matching the session-restore window: an owner who saves, walks
  // away and regrets it after lunch can still step back.
  receiptTtlMs: 24 * 60 * 60_000,
  historyLimit: 50,
  allowUnsafeSourceText: false,
  allowRemoteDev: false,
  editabilityRole: 'owner',
  editabilityPolicyFile: 'astro-visual-editor.policy.json',
  routeField: undefined,
  seoFields: [...SEO_FIELDS],
  zeroStepTextLimit: 60,
  markdownBodyMatch: 'substring',
  showEditorSetup: false,
  showDiscoveryReasons: false,
  allowSourceValueEditing: false,
};

function positiveInteger(value: number | undefined, fallback: number): number {
  return Number.isInteger(value) && Number(value) > 0 ? Number(value) : fallback;
}

function validateSelectors(label: string, selectors: string[]): void {
  for (const selector of selectors) {
    if (!selector.trim() || /[\0\r\n]/u.test(selector)) {
      throw new Error(`${label} contains an invalid CSS selector.`);
    }
  }
}

function validateRelativeMappings(label: string, mappings: Record<string, string>): void {
  for (const [key, filePath] of Object.entries(mappings)) {
    if (!key.trim() || !filePath.trim() || filePath.startsWith('/') || filePath.includes('\0')) {
      throw new Error(`${label} contains an invalid project-relative file mapping.`);
    }
  }
}

function validateTemplates(templates: SectionTemplate[]): void {
  const ids = new Set<string>();
  for (const template of templates) {
    if (!/^[a-z][a-z0-9-]*$/u.test(template.id) || ids.has(template.id)) {
      throw new Error(`Section template id is invalid or duplicated: ${template.id}`);
    }
    if (!template.name.trim() || !template.markup.includes('<section')) {
      throw new Error(`Section template ${template.id} must have a name and section markup.`);
    }
    ids.add(template.id);
  }
}

function validateLockedAreaMessages(messages: LockedAreaMessage[]): void {
  for (const entry of messages) {
    if (!entry.selector?.trim() || /[\0\r\n]/u.test(entry.selector)) {
      throw new Error('lockedAreaMessages contains an invalid CSS selector.');
    }
    if (!entry.message?.trim()) {
      throw new Error(`lockedAreaMessages entry for “${entry.selector}” needs a message.`);
    }
    if (
      entry.route !== undefined &&
      (!entry.route.startsWith('/') || entry.route.includes('://'))
    ) {
      throw new Error(`lockedAreaMessages entry for “${entry.selector}” has an invalid route.`);
    }
  }
}

function validateDemoPages(pages: DemoPage[]): void {
  const ids = new Set<string>();
  const paths = new Set<string>();
  for (const page of pages) {
    if (!/^[a-z][a-z0-9-]*$/u.test(page.id) || ids.has(page.id)) {
      throw new Error(`Demo page id is invalid or duplicated: ${page.id}`);
    }
    if (!page.path.startsWith('/') || page.path.includes('://') || paths.has(page.path)) {
      throw new Error(`Demo page path is invalid or duplicated: ${page.path}`);
    }
    if (!page.label.trim() || !page.description.trim()) {
      throw new Error(`Demo page ${page.id} needs a label and description.`);
    }
    ids.add(page.id);
    paths.add(page.path);
  }
}

function validateRouteField(option: RouteFieldOption | undefined): void {
  if (!option) return;
  if (typeof option.field !== 'string' || !option.field.trim() || /[\0\r\n]/u.test(option.field)) {
    throw new Error('routeField.field must be a non-empty key.');
  }
  const directories = option.directories;
  const unsafe = (directory: unknown): boolean =>
    typeof directory !== 'string' ||
    !directory.trim() ||
    /[\0\r\n]/u.test(directory) ||
    directory.startsWith('/') ||
    directory.startsWith('\\') ||
    /^[A-Za-z]:/u.test(directory) ||
    directory.split(/[\\/]/u).includes('..');
  if (!Array.isArray(directories) || directories.length === 0 || directories.some(unsafe)) {
    throw new Error('routeField.directories must list project-relative directories.');
  }
  if (
    option.automaticMatch !== undefined &&
    !['any-file', 'route-file'].includes(option.automaticMatch)
  ) {
    throw new Error('routeField.automaticMatch must be any-file or route-file.');
  }
}

function validateSeoFields(fields: SeoField[] | undefined): void {
  if (fields === undefined) return;
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new Error('seoFields must list at least one SEO field.');
  }
  const seen = new Set<SeoField>();
  for (const field of fields) {
    if (!SEO_FIELDS.includes(field) || seen.has(field)) {
      throw new Error(`seoFields contains an unknown or duplicate field: ${String(field)}`);
    }
    seen.add(field);
  }
}

function validateZeroStepTextLimit(limit: number | undefined): void {
  if (limit === undefined) return;
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new Error('zeroStepTextLimit must be an integer from 1 to 500.');
  }
}

export function normalizeOptions(options: AstroVisualEditorOptions = {}): NormalizedOptions {
  const normalized: NormalizedOptions = {
    enabled: options.enabled ?? defaults.enabled,
    editableSelectors: options.editableSelectors?.length
      ? [...options.editableSelectors]
      : [...defaults.editableSelectors],
    excludeSelectors: options.excludeSelectors?.length
      ? [...options.excludeSelectors]
      : [...defaults.excludeSelectors],
    fileMappings: { ...options.fileMappings },
    selectorMappings: { ...options.selectorMappings },
    allowedExtensions: options.allowedExtensions?.length
      ? [...new Set(options.allowedExtensions)]
      : [...defaults.allowedExtensions],
    sectionTemplates: options.sectionTemplates?.length
      ? options.sectionTemplates.map((template) => ({ ...template }))
      : defaults.sectionTemplates.map((template) => ({ ...template })),
    demoPages: options.demoPages?.map((page) => ({ ...page })) ?? [],
    lockedAreaMessages: options.lockedAreaMessages?.map((entry) => ({ ...entry })) ?? [],
    maxChanges: positiveInteger(options.maxChanges, defaults.maxChanges),
    maxTextLength: positiveInteger(options.maxTextLength, defaults.maxTextLength),
    maxRequestBytes: positiveInteger(options.maxRequestBytes, defaults.maxRequestBytes),
    maxSourceFileBytes: positiveInteger(options.maxSourceFileBytes, defaults.maxSourceFileBytes),
    requestTimeoutMs: positiveInteger(options.requestTimeoutMs, defaults.requestTimeoutMs),
    receiptTtlMs: positiveInteger(options.receiptTtlMs, defaults.receiptTtlMs),
    historyLimit: positiveInteger(options.historyLimit, defaults.historyLimit),
    allowUnsafeSourceText: options.allowUnsafeSourceText ?? defaults.allowUnsafeSourceText,
    allowRemoteDev: options.allowRemoteDev ?? defaults.allowRemoteDev,
    editabilityRole: options.editabilityRole ?? defaults.editabilityRole,
    editabilityPolicyFile: options.editabilityPolicyFile ?? defaults.editabilityPolicyFile,
    routeField: options.routeField
      ? {
          field: options.routeField.field,
          directories: Array.isArray(options.routeField.directories)
            ? [...options.routeField.directories]
            : [],
          ...(options.routeField.automaticMatch !== undefined
            ? { automaticMatch: options.routeField.automaticMatch }
            : {}),
        }
      : defaults.routeField,
    seoFields: Array.isArray(options.seoFields) ? [...options.seoFields] : [...defaults.seoFields],
    zeroStepTextLimit: options.zeroStepTextLimit ?? defaults.zeroStepTextLimit,
    markdownBodyMatch: options.markdownBodyMatch ?? defaults.markdownBodyMatch,
    showEditorSetup: options.showEditorSetup === true,
    showDiscoveryReasons: options.showDiscoveryReasons === true,
    allowSourceValueEditing: options.allowSourceValueEditing === true,
  };

  validateSelectors('editableSelectors', normalized.editableSelectors);
  validateSelectors('excludeSelectors', normalized.excludeSelectors);
  validateSelectors('selectorMappings', Object.keys(normalized.selectorMappings));
  validateRelativeMappings('fileMappings', normalized.fileMappings);
  validateRelativeMappings('selectorMappings', normalized.selectorMappings);
  validateTemplates(normalized.sectionTemplates);
  validateDemoPages(normalized.demoPages);
  validateLockedAreaMessages(normalized.lockedAreaMessages);
  validateRouteField(options.routeField);
  validateSeoFields(options.seoFields);
  validateZeroStepTextLimit(options.zeroStepTextLimit);
  if (!['substring', 'whole'].includes(normalized.markdownBodyMatch)) {
    throw new Error('markdownBodyMatch must be substring or whole.');
  }
  if (!['owner', 'editor'].includes(normalized.editabilityRole)) {
    throw new Error('editabilityRole must be owner or editor.');
  }
  if (
    !normalized.editabilityPolicyFile.trim() ||
    normalized.editabilityPolicyFile.startsWith('/') ||
    normalized.editabilityPolicyFile.includes('\0') ||
    normalized.editabilityPolicyFile.includes('/') ||
    normalized.editabilityPolicyFile.includes('\\')
  ) {
    throw new Error('editabilityPolicyFile must be a safe file in the project root.');
  }
  return normalized;
}

export function toClientConfig(
  options: NormalizedOptions,
  writeEnabled = true,
  remoteWarning?: string,
  canManageEditability = options.editabilityRole === 'owner',
): ClientEditorConfig {
  return {
    editableSelectors: options.editableSelectors,
    excludeSelectors: options.excludeSelectors,
    fileMappings: options.fileMappings,
    selectorMappings: options.selectorMappings,
    sectionTemplates: options.sectionTemplates,
    demoPages: options.demoPages,
    lockedAreaMessages: options.lockedAreaMessages,
    maxChanges: options.maxChanges,
    maxTextLength: options.maxTextLength,
    requestTimeoutMs: options.requestTimeoutMs,
    allowUnsafeSourceText: options.allowUnsafeSourceText,
    writeEnabled,
    canManageEditability,
    editabilityPolicyFile: options.editabilityPolicyFile,
    routeFieldEnabled: options.routeField !== undefined,
    routeFieldAutomaticMatch: options.routeField?.automaticMatch ?? 'any-file',
    seoFields: options.seoFields,
    zeroStepTextLimit: options.zeroStepTextLimit,
    showEditorSetup: options.showEditorSetup,
    showDiscoveryReasons: options.showDiscoveryReasons,
    allowSourceValueEditing: options.allowSourceValueEditing,
    remoteWarning,
  };
}
