# Design Document: XLIFF Translation Tool

## Overview

The XLIFF Translation Tool is a command-line application written in TypeScript (Node.js) that parses XLIFF 1.2 and 2.0/2.1 files, translates their source segments via a local LM Studio instance (OpenAI-compatible API), and produces translated XLIFF output. The tool preserves XML structure, inline markup, and supports domain context files for improved translation quality. It deduplicates identical source segments to minimize LLM calls and reports progress throughout the translation process.

### Key Design Decisions

- **Language: TypeScript on Node.js** — Strong typing, rich XML ecosystem, and good CLI tooling.
- **XML Parsing: `fast-xml-parser`** — High-performance XML parser that preserves attributes, comments, processing instructions, and CDATA. Supports both parsing and building (serialization).
- **CLI Framework: `commander`** — Lightweight, well-established CLI argument parsing.
- **LLM Backend: LM Studio** — Local LLM server exposing an OpenAI-compatible `/v1/chat/completions` endpoint. No API key required for local usage.
- **HTTP Client: Node.js native `fetch`** — Available in Node 18+, no extra dependency needed for LLM API calls.
- **Property-Based Testing: `fast-check`** — Mature PBT library for TypeScript/JavaScript.
- **Unit Testing: `vitest`** — Fast, modern test runner with good TypeScript support.

## Architecture

The application follows a pipeline architecture with clear separation of concerns:

```mermaid
graph TD
    A[CLI Entry Point] --> B[Argument Parser]
    B --> C[XLIFF Parser]
    C --> D[Deduplicator]
    D --> E[Translation Engine]
    E --> F[XLIFF Pretty Printer]
    F --> G[File Writer]

    H[Context File Reader] --> E
    E --> I[Progress Reporter]

    subgraph Core Pipeline
        C
        D
        E
        F
    end

    subgraph I/O
        A
        B
        G
        H
    end
```

### Data Flow

1. CLI parses arguments and validates inputs (file existence, required args).
2. Parser reads the input XLIFF file, detects version (1.2 vs 2.0/2.1), and produces an internal `XliffDocument` representation.
3. Deduplicator groups translation units by source segment text + inline markup fingerprint, producing unique segments to translate.
4. Translation Engine iterates unique segments, constructs prompts (including optional domain context), sends them to the LLM, extracts translated text, and applies results to all units in each duplicate group.
5. Pretty Printer serializes the updated `XliffDocument` back to valid XLIFF XML.
6. File Writer writes the output to disk.
7. Progress Reporter emits status updates throughout steps 3–5.

## Components and Interfaces

### 1. CLI Module (`cli.ts`)

Responsible for argument parsing, validation, and orchestrating the pipeline.

```typescript
interface CliArgs {
  input: string;           // Path to input XLIFF file
  targetLanguage: string;  // BCP 47 language code
  output?: string;         // Optional output path
  endpoint: string;        // LLM API URL (default: http://localhost:1234/v1/chat/completions)
  model?: string;          // LLM model name (uses LM Studio's loaded model if not specified)
  context?: string;        // Path to domain context file
}

function parseArgs(argv: string[]): CliArgs;
function resolveOutputPath(input: string, output?: string): string;
async function run(args: CliArgs): Promise<void>;
```

### 2. XLIFF Parser (`parser.ts`)

Parses XLIFF XML into an internal representation. Handles version detection and namespace differences.

```typescript
type XliffVersion = '1.2' | '2.0';

interface ParseResult {
  document: XliffDocument;
  version: XliffVersion;
  sourceLanguage: string;
}

function parseXliff(xmlContent: string): ParseResult;
function detectVersion(xmlContent: string): XliffVersion;
```

### 3. XLIFF Pretty Printer (`printer.ts`)

Serializes the internal representation back to valid XLIFF XML.

```typescript
function printXliff(document: XliffDocument): string;
```

### 4. Translation Engine (`engine.ts`)

Manages LLM communication, prompt construction, response extraction, and retry logic.

```typescript
interface TranslationRequest {
  sourceText: string;
  sourceLanguage: string;
  targetLanguage: string;
  inlineElements: InlineElement[];
  domainContext?: string;
  model?: string;
}

interface TranslationResult {
  translatedText: string;
  success: boolean;
  error?: string;
}

interface TranslationEngineConfig {
  endpoint: string;
  model?: string;
  maxRetries: number;       // Default: 3
  domainContext?: string;
}

function createTranslationEngine(config: TranslationEngineConfig): TranslationEngine;

interface TranslationEngine {
  translate(request: TranslationRequest): Promise<TranslationResult>;
}
```

### 5. Deduplicator (`deduplicator.ts`)

Groups translation units by identical source content (considering inline markup).

```typescript
interface DeduplicationResult {
  uniqueSegments: UniqueSegment[];
  totalUnits: number;
  uniqueCount: number;
}

interface UniqueSegment {
  sourceText: string;
  inlineFingerprint: string;
  unitIndices: number[];     // Indices into the original TranslationUnit array
}

function deduplicateUnits(units: TranslationUnit[]): DeduplicationResult;
function computeInlineFingerprint(unit: TranslationUnit): string;
```

### 6. Progress Reporter (`progress.ts`)

Emits progress updates to stderr so stdout remains clean for piping.

```typescript
interface ProgressReporter {
  onStart(info: TranslationStartInfo): void;
  onSegmentComplete(current: number, total: number, totalUnits: number): void;
  onComplete(summary: TranslationSummary): void;
  onWarning(message: string): void;
}

interface TranslationStartInfo {
  xliffVersion: XliffVersion;
  sourceLanguage: string;
  targetLanguage: string;
  totalUnits: number;
  uniqueSegments: number;
  contextFile?: string;
}

interface TranslationSummary {
  totalSegments: number;
  uniqueSegments: number;
  successCount: number;
  failureCount: number;
  outputPath: string;
}

function createProgressReporter(): ProgressReporter;
```

### 7. Context File Reader (`context.ts`)

Reads and validates the optional domain context file.

```typescript
interface ContextResult {
  content: string;
  isEmpty: boolean;
}

function readContextFile(path: string): Promise<ContextResult>;
```


## Data Models

### XliffDocument

The central data model representing a parsed XLIFF file. Designed to preserve all structural information for lossless round-tripping.

```typescript
interface XliffDocument {
  version: XliffVersion;
  rawXmlDeclaration?: string;        // e.g., <?xml version="1.0" encoding="UTF-8"?>
  sourceLanguage: string;
  targetLanguage?: string;
  translationUnits: TranslationUnit[];
  /** Preserves the full parsed XML tree for serialization fidelity */
  rawTree: Record<string, unknown>;
}

interface TranslationUnit {
  id: string;
  source: SegmentContent;
  target?: SegmentContent;
  /** Attributes on the trans-unit / unit element */
  attributes: Record<string, string>;
  /** Reference path into rawTree for updating target in-place */
  treePath: (string | number)[];
}

interface SegmentContent {
  /** Plain text with inline elements stripped (used for dedup comparison) */
  plainText: string;
  /** Full mixed content including inline elements, as raw XML string */
  rawContent: string;
  /** Parsed inline elements for markup preservation checks */
  inlineElements: InlineElement[];
}

interface InlineElement {
  /** Element tag name: bpt, ept, ph, x, g, mrk, etc. */
  tag: string;
  /** Element id attribute if present */
  id?: string;
  /** Full raw XML of this inline element */
  rawXml: string;
}
```

### Prompt Template

The translation prompt sent to the LLM follows a structured format:

```typescript
interface PromptTemplate {
  systemPrompt: string;
  userPrompt: string;
}

function buildPrompt(request: TranslationRequest): PromptTemplate;
```

Example system prompt:
```
You are a professional translator. Translate the following text from {sourceLanguage} to {targetLanguage}.
Return ONLY the translated text, without any explanation, preamble, or additional commentary.
Preserve all XML inline elements exactly as they appear (e.g., <bpt id="1">, </ept>, <ph id="2"/>, <x id="3"/>).
Do not translate, modify, or remove any XML tags.
```

When a domain context file is provided, it is appended to the system prompt:
```
Domain context for this translation:
{contextFileContent}
```

### LLM API Request/Response

Targeting the LM Studio OpenAI-compatible `/v1/chat/completions` endpoint:

```typescript
interface LmStudioRequest {
  model: string;
  messages: Array<{
    role: 'system' | 'user';
    content: string;
  }>;
  temperature?: number;    // Default: 0.3 for consistent translations
  stream: false;
}

interface LmStudioResponse {
  choices: Array<{
    message: {
      content: string;
    };
    finish_reason: string;
  }>;
}
```

### Error Types

```typescript
type AppError =
  | { kind: 'file_not_found'; path: string }
  | { kind: 'file_not_readable'; path: string }
  | { kind: 'invalid_xml'; message: string; line?: number; column?: number }
  | { kind: 'unsupported_xliff'; detectedRoot: string }
  | { kind: 'llm_unreachable'; endpoint: string }
  | { kind: 'llm_bad_response'; unitId: string; attempts: number }
  | { kind: 'missing_argument'; argument: string };
```

### Interaction Sequence

```mermaid
sequenceDiagram
    participant User
    participant CLI
    participant Parser
    participant Dedup as Deduplicator
    participant Engine as Translation Engine
    participant LLM as Local LLM
    participant Printer as Pretty Printer
    participant Progress

    User->>CLI: xliff-translate --input file.xlf --target-language fr
    CLI->>CLI: Validate arguments
    CLI->>Parser: parseXliff(fileContent)
    Parser-->>CLI: ParseResult {document, version, sourceLanguage}
    CLI->>Progress: onStart({version, srcLang, tgtLang, units})
    CLI->>Dedup: deduplicateUnits(translationUnits)
    Dedup-->>CLI: DeduplicationResult {uniqueSegments, counts}

    loop For each unique segment
        CLI->>Engine: translate(request)
        Engine->>LLM: POST /v1/chat/completions
        LLM-->>Engine: LmStudioResponse
        Engine-->>CLI: TranslationResult
        CLI->>Progress: onSegmentComplete(i, uniqueCount, totalUnits)
    end

    CLI->>Printer: printXliff(document)
    Printer-->>CLI: xmlString
    CLI->>CLI: Write output file
    CLI->>Progress: onComplete(summary)
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: XLIFF Parse–Print Round Trip

*For any* valid XLIFF document (1.2 or 2.0/2.1), parsing the document, pretty-printing the result, and then parsing again shall produce an internal representation equivalent to the first parse.

**Validates: Requirements 1.5, 1.6**

### Property 2: XLIFF Version Detection

*For any* valid XLIFF document, the parser shall detect the correct version (1.2 or 2.0/2.1) based on the namespace declaration in the document, and the detected version shall match the actual version used to construct the document.

**Validates: Requirements 1.2**

### Property 3: Malformed XML Rejection

*For any* string that is not well-formed XML, the parser shall return an error result (not throw an unhandled exception) containing a descriptive message.

**Validates: Requirements 1.3**

### Property 4: Non-XLIFF XML Rejection

*For any* well-formed XML document that does not use a recognized XLIFF namespace, the parser shall return an error indicating the file is not a supported XLIFF version.

**Validates: Requirements 1.4**

### Property 5: Prompt Construction Completeness

*For any* translation request with a source segment, source language, target language, optional inline elements, and optional domain context, the constructed prompt shall contain: (a) the source language, (b) the target language, (c) the source segment text, (d) inline element preservation instructions if inline elements are present, and (e) the domain context content if provided.

**Validates: Requirements 2.2, 6.1, 7.2**

### Property 6: Retry Exhaustion on Bad Responses

*For any* source segment where the LLM returns empty or malformed responses on every attempt, the translation engine shall make exactly 3 retry attempts (4 total calls) before returning an error result for that segment.

**Validates: Requirements 2.5**

### Property 7: Output Targets Populated

*For any* set of translation units where translation succeeds, the output XLIFF document shall have every corresponding target segment populated with the translated text, including overwriting any pre-existing target content.

**Validates: Requirements 3.1, 3.3**

### Property 8: Target Language Attribute Set

*For any* target language BCP 47 code provided by the user, the output XLIFF document's header shall contain a `target-language` attribute matching that code exactly.

**Validates: Requirements 3.4**

### Property 9: Default Output Path Derivation

*For any* input file path, when no explicit output path is provided, the derived output path shall equal the input filename with `_translated` inserted before the file extension.

**Validates: Requirements 4.3**

### Property 10: Start Info Display Completeness

*For any* translation start info (including XLIFF version, source language, target language, total unit count, and optional context file path), the displayed start message shall contain all provided fields.

**Validates: Requirements 5.3, 7.3**

### Property 11: Completion Summary Completeness

*For any* translation run result, the completion summary shall include the total number of segments translated, the number of unique segments, the number of failures, and the output file path.

**Validates: Requirements 5.2, 8.4**

### Property 12: Inline Element Missing Warning

*For any* source segment containing inline elements and a translation response that is missing one or more of those elements, the translation engine shall produce a warning identifying the translation unit and the missing elements.

**Validates: Requirements 6.2**

### Property 13: Deduplication Grouping Correctness

*For any* list of translation units, the deduplicator shall group units such that all units within a group have identical source text and identical inline element fingerprints, and no two groups share the same (source text, fingerprint) pair.

**Validates: Requirements 8.1**

### Property 14: Deduplicated Translation Consistency

*For any* duplicate group (units sharing identical source text and inline markup), after translation, all units in the group shall have the same target segment text.

**Validates: Requirements 8.2**

### Property 15: Dedup Progress Reporting

*For any* deduplication result with N unique segments and M total units, progress reporting shall display counts based on unique segments (not total units), and the reported unique count shall equal N.

**Validates: Requirements 8.3**

### Property 16: Inline-Aware Dedup Fingerprinting

*For any* two translation units with identical plain source text but different inline element structures, the deduplicator shall place them in separate groups and translate each independently.

**Validates: Requirements 8.5**

### Property 17: Non-Translatable Content Preservation

*For any* valid XLIFF document processed through the full pipeline (parse → translate → print), all original XML attributes, comments, and processing instructions that are not part of target segments shall be preserved in the output.

**Validates: Requirements 3.2**

## Error Handling

### Error Strategy

The application uses a result-based error handling pattern. Functions return typed error results rather than throwing exceptions, enabling the caller to handle errors explicitly.

| Error Scenario | Component | Behavior |
|---|---|---|
| File not found / not readable | CLI | Display error message, exit code 1 |
| Malformed XML | Parser | Return error with location info |
| Valid XML, not XLIFF | Parser | Return error stating unsupported format |
| LLM endpoint unreachable | Translation Engine | Return error with endpoint URL |
| LLM empty/malformed response | Translation Engine | Retry up to 3 times, then return error |
| Translation failure for a unit | CLI | Leave target empty, log warning, continue |
| Missing required CLI argument | CLI | Display usage message, exit code 1 |
| Context file not found | CLI | Display error message, exit code 1 |
| Context file empty | CLI | Log warning, proceed without context |
| Inline elements missing in response | Translation Engine | Log warning, use response as-is |

### Retry Logic

The translation engine implements exponential backoff for retries:
- Attempt 1: immediate
- Attempt 2: 1 second delay
- Attempt 3: 2 second delay
- Attempt 4 (final): 4 second delay
- After 4 total attempts: return error for that segment

### Graceful Degradation

Translation failures for individual segments do not halt the entire process. The tool continues translating remaining segments, logs warnings for failures, and reports the failure count in the completion summary.

## Testing Strategy

### Dual Testing Approach

The project uses both unit tests and property-based tests for comprehensive coverage:

- **Unit tests** (`vitest`): Verify specific examples, edge cases, integration points, and error conditions.
- **Property-based tests** (`fast-check` with `vitest`): Verify universal properties across randomly generated inputs with minimum 100 iterations per property.

### Property-Based Testing Configuration

- Library: `fast-check` (npm package)
- Runner: `vitest`
- Minimum iterations: 100 per property test
- Each property test must reference its design document property with a tag comment:
  ```
  // Feature: xliff-translation-tool, Property {number}: {property_text}
  ```
- Each correctness property is implemented by a single property-based test.

### Test Organization

```
tests/
  parser.test.ts          # Unit + property tests for XLIFF parsing
  printer.test.ts         # Unit + property tests for XLIFF serialization
  roundtrip.test.ts       # Property tests for parse-print round trip (Property 1)
  engine.test.ts          # Unit + property tests for translation engine
  prompt.test.ts          # Property tests for prompt construction (Property 5)
  deduplicator.test.ts    # Unit + property tests for deduplication
  cli.test.ts             # Unit tests for CLI argument parsing and orchestration
  progress.test.ts        # Unit + property tests for progress reporting
  generators/
    xliff.ts              # fast-check arbitraries for XLIFF documents
    segments.ts           # fast-check arbitraries for translation units and segments
```

### Key Test Generators

Property tests require custom `fast-check` arbitraries to generate valid test data:

- **XLIFF Document Generator**: Produces valid XLIFF 1.2 and 2.0/2.1 documents with random translation units, attributes, inline elements, comments, and processing instructions.
- **Translation Unit Generator**: Produces units with random source text, optional inline elements (`bpt`, `ept`, `ph`, `x`, `g`, `mrk`), and optional pre-existing targets.
- **Inline Element Generator**: Produces random inline XLIFF elements with valid structure.
- **Malformed XML Generator**: Produces strings that are not well-formed XML (unclosed tags, invalid characters, etc.).
- **Non-XLIFF XML Generator**: Produces valid XML documents that use non-XLIFF root elements and namespaces.

### Unit Test Focus Areas

- CLI argument parsing: specific valid/invalid argument combinations
- File I/O error conditions: missing files, permission errors
- LLM response extraction: specific response formats
- LLM error conditions: unreachable endpoint, empty responses
- Context file edge cases: empty file, missing file
- XLIFF version-specific parsing: known 1.2 and 2.0 document structures
- Inline element detection in specific XLIFF samples
