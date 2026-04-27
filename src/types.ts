export type XliffVersion = '1.2' | '2.0';

export interface InlineElement {
  /** Element tag name: bpt, ept, ph, x, g, mrk, etc. */
  tag: string;
  /** Element id attribute if present */
  id?: string;
  /** Full raw XML of this inline element */
  rawXml: string;
}

export interface SegmentContent {
  /** Plain text with inline elements stripped (used for dedup comparison) */
  plainText: string;
  /** Full mixed content including inline elements, as raw XML string */
  rawContent: string;
  /** Parsed inline elements for markup preservation checks */
  inlineElements: InlineElement[];
}

export interface TranslationUnit {
  id: string;
  source: SegmentContent;
  target?: SegmentContent;
  /** Attributes on the trans-unit / unit element */
  attributes: Record<string, string>;
  /** Reference path into rawTree for updating target in-place */
  treePath: (string | number)[];
}

export interface XliffDocument {
  version: XliffVersion;
  rawXmlDeclaration?: string;
  sourceLanguage: string;
  targetLanguage?: string;
  translationUnits: TranslationUnit[];
  /** Preserves the full parsed XML tree for serialization fidelity */
  rawTree: Record<string, unknown>;
}

export type AppError =
  | { kind: 'file_not_found'; path: string }
  | { kind: 'file_not_readable'; path: string }
  | { kind: 'invalid_xml'; message: string; line?: number; column?: number }
  | { kind: 'unsupported_xliff'; detectedRoot: string }
  | { kind: 'llm_unreachable'; endpoint: string }
  | { kind: 'llm_bad_response'; unitId: string; attempts: number }
  | { kind: 'missing_argument'; argument: string };

export interface CliArgs {
  input: string;
  targetLanguage: string;
  output?: string;
  endpoint: string;
  model?: string;
  context?: string;
}

export interface TranslationRequest {
  sourceText: string;
  sourceLanguage: string;
  targetLanguage: string;
  inlineElements: InlineElement[];
  domainContext?: string;
  model?: string;
}

export interface TranslationResult {
  translatedText: string;
  success: boolean;
  error?: string;
  warnings?: string[];
}

export interface TranslationEngineConfig {
  endpoint: string;
  model?: string;
  maxRetries: number;
  domainContext?: string;
}

export interface TranslationEngine {
  translate(request: TranslationRequest): Promise<TranslationResult>;
}

export interface UniqueSegment {
  sourceText: string;
  inlineFingerprint: string;
  unitIndices: number[];
}

export interface DeduplicationResult {
  uniqueSegments: UniqueSegment[];
  totalUnits: number;
  uniqueCount: number;
}

export interface TranslationStartInfo {
  xliffVersion: XliffVersion;
  sourceLanguage: string;
  targetLanguage: string;
  totalUnits: number;
  uniqueSegments: number;
  contextFile?: string;
}

export interface TranslationSummary {
  totalSegments: number;
  uniqueSegments: number;
  successCount: number;
  failureCount: number;
  outputPath: string;
}

export interface ContextResult {
  content: string;
  isEmpty: boolean;
}

export interface ProgressReporter {
  onStart(info: TranslationStartInfo): void;
  onSegmentComplete(current: number, total: number, totalUnits: number): void;
  onComplete(summary: TranslationSummary): void;
  onWarning(message: string): void;
}

export interface PromptTemplate {
  systemPrompt: string;
  userPrompt: string;
}
