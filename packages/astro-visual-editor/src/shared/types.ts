export type EditableFileExtension =
  '.astro' | '.md' | '.mdx' | '.mdoc' | '.json' | '.jsonc' | '.yaml' | '.yml';

export interface SectionTemplate {
  id: string;
  name: string;
  description: string;
  /** Astro/HTML markup. Use {{id}} where the generated section id belongs. */
  markup: string;
}

export type ClientSectionTemplate = SectionTemplate;

/** Optional local routes shown by a project's demonstration configuration. */
export interface DemoPage {
  id: string;
  label: string;
  path: string;
  description: string;
}

export type EditabilityEffect = 'allow' | 'deny';
export type EditabilityRuleScope = 'element' | 'selector';

export interface EditabilityRule {
  id: string;
  effect: EditabilityEffect;
  scope: EditabilityRuleScope;
  route: string;
  selector: string;
  filePath?: string;
  sourcePath?: string;
}

export interface EditabilityPolicy {
  version: 1;
  rules: EditabilityRule[];
  regions?: SectionRegionRule[];
}

export interface SectionRegionItem {
  id: string;
  sourceKey: string;
}

export interface SectionRegionRule {
  id: string;
  route: string;
  selector: string;
  filePath: string;
  sourcePath: string;
  items: SectionRegionItem[];
}

export interface BaseEditorChange {
  id: string;
  filePath: string;
  route: string;
}

/**
 * What oldText and newText of a text change hold: the text the page shows
 * (the default) or the value as written in the source field, markup included.
 */
export type TextValueFormat = 'rendered' | 'source';

export interface TextEditorChange extends BaseEditorChange {
  kind: 'text';
  oldText: string;
  newText: string;
  /** Session-scoped element identity so re-edits update in place even when
   *  structural changes renumber every selector on the page. */
  elementUid?: string;
  selector?: string;
  /** Required for JSON/YAML and recommended for frontmatter, e.g. hero.title. */
  sourcePath?: string;
  /** Absent means 'rendered'. 'source' needs the allowSourceValueEditing option. */
  valueFormat?: TextValueFormat;
}

export type SeoField =
  'title' | 'description' | 'keywords' | 'canonical' | 'ogTitle' | 'ogDescription' | 'robots';

/** Every SEO field the editor knows, in the order the dialog shows them. */
export const SEO_FIELDS: readonly SeoField[] = [
  'title',
  'description',
  'keywords',
  'canonical',
  'ogTitle',
  'ogDescription',
  'robots',
];

export type SeoValues = Record<SeoField, string>;

export interface SeoEditorChange extends BaseEditorChange {
  kind: 'seo';
  before: SeoValues;
  after: SeoValues;
}

export interface SectionDescriptor {
  id: string;
  /** Human-readable rendered label used only in the review UI. */
  label?: string;
  templateId?: string;
  sourceKey?: string;
}

export interface SectionsEditorChange extends BaseEditorChange {
  kind: 'sections';
  regionId: string;
  sourcePath?: string;
  before: SectionDescriptor[];
  after: SectionDescriptor[];
}

export type EditorChange = TextEditorChange | SeoEditorChange | SectionsEditorChange;

/** Plain-language explanation shown to editors on content the tool cannot edit. */
export interface LockedAreaMessage {
  /** CSS selector for the locked area; matched with closest(), so it may target an ancestor. */
  selector: string;
  /** Optional route filter, e.g. "/services". A trailing * matches route prefixes. */
  route?: string;
  /** Owner-facing sentence explaining why this content is not editable here. */
  message: string;
  /** Optional owner-facing sentence explaining what would make it editable. */
  action?: string;
}

/**
 * Which file a text may be matched to without asking: any file with a single
 * candidate, or only the file that declares the current route.
 */
export type RouteFieldAutomaticMatch = 'any-file' | 'route-file';

export interface ClientEditorConfig {
  editableSelectors: string[];
  excludeSelectors: string[];
  fileMappings: Record<string, string>;
  selectorMappings: Record<string, string>;
  sectionTemplates: ClientSectionTemplate[];
  demoPages: DemoPage[];
  lockedAreaMessages: LockedAreaMessage[];
  maxChanges: number;
  maxTextLength: number;
  requestTimeoutMs: number;
  allowUnsafeSourceText: boolean;
  writeEnabled: boolean;
  canManageEditability: boolean;
  editabilityPolicyFile: string;
  /** True when the routeField option prefers the route's own source file. */
  routeFieldEnabled: boolean;
  /** Files the automatic matching accepts; 'any-file' without the routeField option. */
  routeFieldAutomaticMatch: RouteFieldAutomaticMatch;
  /** SEO fields the dialog offers; the others stay hidden and unchanged. */
  seoFields: SeoField[];
  /** Texts sent in one zero-step discovery batch. */
  zeroStepTextLimit: number;
  /** Shows the Editor Setup button when the user may also manage editability. */
  showEditorSetup: boolean;
  /** Explains in the lock hint why the automatic source search left a text protected. */
  showDiscoveryReasons: boolean;
  /** Edits an annotated text with nested markup as its source value. */
  allowSourceValueEditing: boolean;
  remoteWarning?: string;
}

export interface ClientMessage {
  clientId: string;
}

export interface SaveRequest extends ClientMessage {
  requestId: string;
  changes: EditorChange[];
}

export interface DiffLine {
  kind: 'context' | 'remove' | 'add';
  text: string;
  oldLine?: number;
  newLine?: number;
}

export interface FileDiff {
  filePath: string;
  beforeHash: string;
  afterHash: string;
  lines: DiffLine[];
}

export interface PreviewResponse extends ClientMessage {
  requestId: string;
  success: boolean;
  diffs?: FileDiff[];
  error?: string;
  failedChangeId?: string;
}

export interface SaveResponse extends ClientMessage {
  requestId: string;
  success: boolean;
  files?: string[];
  changeCount?: number;
  receiptId?: string;
  error?: string;
  failedChangeId?: string;
}

export interface ReceiptRequest extends ClientMessage {
  requestId: string;
}

export interface ReceiptResponse extends ClientMessage {
  requestId: string;
  status: 'success' | 'failed' | 'unknown';
  response?: SaveResponse;
}

export interface RevertRequest extends ClientMessage {
  requestId: string;
  receiptId: string;
}

export interface RevertResponse extends ClientMessage {
  requestId: string;
  receiptId: string;
  success: boolean;
  files?: string[];
  error?: string;
}

export interface SessionStateRequest extends ClientMessage {
  requestId: string;
}

export interface SessionStateResponse extends ClientMessage {
  requestId: string;
  /** True when this session has at least one saved change that can be rewound. */
  available: boolean;
  /** Project-relative files the restore would rewind. */
  files: string[];
}

export interface SessionRestoreRequest extends ClientMessage {
  requestId: string;
}

export interface SessionRestoreResponse extends ClientMessage {
  requestId: string;
  success: boolean;
  /** Files rewound to their state before this session's first save. */
  files?: string[];
  error?: string;
}

export interface HistoryEntry {
  receiptId: string;
  createdAt: number;
  files: string[];
  changeCount: number;
  status: 'committed' | 'reverted';
}

export interface HistoryResponse extends ClientMessage {
  requestId: string;
  entries: HistoryEntry[];
}

export interface EditabilityPolicyRequest extends ClientMessage {
  requestId: string;
}

export interface EditabilityPolicyChangeRequest extends EditabilityPolicyRequest {
  expectedHash: string;
  policy: EditabilityPolicy;
}

export interface EditabilityPolicyResponse extends ClientMessage {
  requestId: string;
  success: boolean;
  policy?: EditabilityPolicy;
  policyHash?: string;
  policyFile?: string;
  canManage?: boolean;
  diff?: FileDiff;
  error?: string;
}

export interface SourceDiscoveryRequest extends ClientMessage {
  requestId: string;
  route: string;
  selector: string;
  text: string;
  hintedFilePath?: string;
  /** Zero-step resolution: many texts resolved in one bounded source scan. */
  batch?: Array<{ selector: string; text: string }>;
}

export type SourceCandidateFormat = 'astro' | 'markdown' | 'json' | 'yaml';

export interface SourceCandidate {
  id: string;
  filePath: string;
  sourcePath?: string;
  format: SourceCandidateFormat;
  line: number;
  confidence: 'exact' | 'likely';
  reason: string;
  /** Set when the routeField option assigns the current route to this file. */
  routeFieldMatch?: boolean;
}

export interface SourceDiscoveryBatchResult {
  selector: string;
  candidates: SourceCandidate[];
  /** With showDiscoveryReasons: all candidates before the 20-entry cut. */
  candidateCount?: number;
  /** With showDiscoveryReasons: distinct files among all candidates. */
  fileCount?: number;
  /** With showDiscoveryReasons: Markdown body occurrences rejected by markdownBodyMatch 'whole'. */
  partialMatchCount?: number;
  /**
   * With showDiscoveryReasons: Markdoc body occurrences inside tags, code
   * fences or comments, which are never matched; only when above zero.
   */
  markupMatchCount?: number;
}

export interface SourceDiscoveryResponse extends ClientMessage {
  requestId: string;
  success: boolean;
  candidates?: SourceCandidate[];
  /** Batch-mode results, one entry per requested selector. */
  results?: SourceDiscoveryBatchResult[];
  searchedFiles?: number;
  truncated?: boolean;
  /** Batch mode with automaticMatch 'route-file': the route's own file, null without a single one. */
  routeFile?: string | null;
  error?: string;
}

export interface SeoFieldCapability {
  /** False when no safe literal source location exists for this field. */
  editable: boolean;
  /** The literal source value the adapter will compare against when saving. */
  value: string;
  /** Plain-language explanation shown beside a field that cannot be saved. */
  reason?: string;
}

export interface SeoCapabilitiesRequest extends ClientMessage {
  requestId: string;
  filePath: string;
  /** Sent only with the routeField option: the server may answer for the route's own file. */
  route?: string;
}

/** Asks for the value of one field as it is written in the source file. */
export interface SourceValueRequest extends ClientMessage {
  requestId: string;
  filePath: string;
  sourcePath: string;
}

export interface SourceValueResponse extends ClientMessage {
  requestId: string;
  success: boolean;
  filePath?: string;
  sourcePath?: string;
  /** The value a save compares against, markup included. */
  value?: string;
  error?: string;
}

export interface SeoCapabilitiesResponse extends ClientMessage {
  requestId: string;
  success: boolean;
  filePath?: string;
  fields?: Record<SeoField, SeoFieldCapability>;
  error?: string;
}

export interface SectionDiscoveryRequest extends ClientMessage {
  requestId: string;
  route: string;
  selector: string;
  itemCount: number;
  containerTag?: string;
  itemTags?: string[];
  hintedFilePath?: string;
}

export interface SectionRegionCandidate {
  id: string;
  filePath: string;
  sourcePath: string;
  line: number;
  confidence: 'exact' | 'likely';
  containerTag?: string;
  itemTags?: string[];
  itemValues?: string[][];
  reason: string;
  items: SectionRegionItem[];
}

export interface SectionDiscoveryResponse extends ClientMessage {
  requestId: string;
  success: boolean;
  candidates?: SectionRegionCandidate[];
  searchedFiles?: number;
  error?: string;
}

export interface ApplyBatchResult {
  files: string[];
  changeCount: number;
  receiptId: string;
}
