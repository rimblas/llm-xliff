# Implementation Plan: XLIFF Translation Tool

## Overview

Incrementally build a TypeScript/Node.js CLI tool that parses XLIFF 1.2 and 2.0/2.1 files, translates segments via a local LM Studio LLM, and produces translated XLIFF output. Each task builds on the previous, wiring components together progressively. Property-based tests use `fast-check` with `vitest`.

## Tasks

- [ ] 1. Project setup and core data models
  - [ ] 1.1 Initialize project structure with TypeScript, vitest, fast-check, fast-xml-parser, and commander
    - Create `package.json` with dependencies: `fast-xml-parser`, `commander`, and devDependencies: `vitest`, `fast-check`, `typescript`, `@types/node`
    - Create `tsconfig.json` with strict mode, ES2022 target, Node module resolution
    - Create `vitest.config.ts`
    - Create directory structure: `src/`, `tests/`, `tests/generators/`
    - _Requirements: 4.1–4.7_

  - [ ] 1.2 Define core data model interfaces and types
    - Create `src/types.ts` with all interfaces: `XliffDocument`, `TranslationUnit`, `SegmentContent`, `InlineElement`, `XliffVersion`, `AppError`, `CliArgs`, `TranslationRequest`, `TranslationResult`, `TranslationEngineConfig`, `DeduplicationResult`, `UniqueSegment`, `TranslationStartInfo`, `TranslationSummary`, `ContextResult`, `PromptTemplate`
    - _Requirements: 1.1, 1.2, 2.1, 3.1, 8.1_

- [ ] 2. XLIFF Parser
  - [ ] 2.1 Implement XLIFF version detection and parser
    - Create `src/parser.ts` with `detectVersion()` and `parseXliff()` functions
    - Use `fast-xml-parser` to parse XML, detect XLIFF 1.2 vs 2.0/2.1 by namespace
    - Extract translation units into `TranslationUnit[]` with source content, inline elements, attributes, and tree paths
    - Handle both XLIFF 1.2 (`<trans-unit>`) and 2.0/2.1 (`<unit>/<segment>`) structures
    - Return typed `AppError` for malformed XML, non-XLIFF XML, and unsupported versions
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [ ]* 2.2 Write property test: XLIFF Version Detection (Property 2)
    - **Property 2: XLIFF Version Detection**
    - **Validates: Requirements 1.2**

  - [ ]* 2.3 Write property test: Malformed XML Rejection (Property 3)
    - **Property 3: Malformed XML Rejection**
    - **Validates: Requirements 1.3**

  - [ ]* 2.4 Write property test: Non-XLIFF XML Rejection (Property 4)
    - **Property 4: Non-XLIFF XML Rejection**
    - **Validates: Requirements 1.4**

- [ ] 3. XLIFF Pretty Printer and round-trip
  - [ ] 3.1 Implement XLIFF Pretty Printer
    - Create `src/printer.ts` with `printXliff()` function
    - Serialize `XliffDocument` back to valid XLIFF XML using `fast-xml-parser` builder
    - Preserve XML declaration, namespaces, attributes, comments, and processing instructions
    - Set `target-language` attribute in the output header
    - _Requirements: 1.5, 3.2, 3.4_

  - [ ]* 3.2 Write property test: Parse–Print Round Trip (Property 1)
    - **Property 1: XLIFF Parse–Print Round Trip**
    - Create `tests/generators/xliff.ts` with fast-check arbitraries for valid XLIFF 1.2 and 2.0/2.1 documents
    - Create `tests/roundtrip.test.ts`
    - **Validates: Requirements 1.5, 1.6**

  - [ ]* 3.3 Write property test: Target Language Attribute Set (Property 8)
    - **Property 8: Target Language Attribute Set**
    - **Validates: Requirements 3.4**

  - [ ]* 3.4 Write property test: Non-Translatable Content Preservation (Property 17)
    - **Property 17: Non-Translatable Content Preservation**
    - **Validates: Requirements 3.2**

- [ ] 4. Checkpoint - Ensure parser and printer tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Deduplicator
  - [ ] 5.1 Implement segment deduplication
    - Create `src/deduplicator.ts` with `deduplicateUnits()` and `computeInlineFingerprint()` functions
    - Group translation units by identical `plainText` + inline element fingerprint
    - Return `DeduplicationResult` with unique segments and unit index mappings
    - _Requirements: 8.1, 8.2, 8.5_

  - [ ]* 5.2 Write property test: Deduplication Grouping Correctness (Property 13)
    - **Property 13: Deduplication Grouping Correctness**
    - Create `tests/generators/segments.ts` with fast-check arbitraries for translation units and segments
    - **Validates: Requirements 8.1**

  - [ ]* 5.3 Write property test: Inline-Aware Dedup Fingerprinting (Property 16)
    - **Property 16: Inline-Aware Dedup Fingerprinting**
    - **Validates: Requirements 8.5**

- [ ] 6. Translation Engine
  - [ ] 6.1 Implement prompt construction
    - Create `src/prompt.ts` with `buildPrompt()` function
    - Include source language, target language, source text in user prompt
    - Include inline element preservation instructions when inline elements are present
    - Append domain context to system prompt when provided
    - _Requirements: 2.2, 6.1, 7.2_

  - [ ]* 6.2 Write property test: Prompt Construction Completeness (Property 5)
    - **Property 5: Prompt Construction Completeness**
    - **Validates: Requirements 2.2, 6.1, 7.2**

  - [ ] 6.3 Implement translation engine with LLM communication and retry logic
    - Create `src/engine.ts` with `createTranslationEngine()` factory
    - Use native `fetch` to POST to LM Studio `/v1/chat/completions` endpoint
    - Extract translated text from LLM response, stripping preamble
    - Implement exponential backoff retry (up to 3 retries, 4 total attempts)
    - Detect missing inline elements in response and produce warnings
    - Return typed `TranslationResult` with success/error status
    - _Requirements: 2.1, 2.3, 2.4, 2.5, 6.2_

  - [ ]* 6.4 Write property test: Retry Exhaustion on Bad Responses (Property 6)
    - **Property 6: Retry Exhaustion on Bad Responses**
    - **Validates: Requirements 2.5**

  - [ ]* 6.5 Write property test: Inline Element Missing Warning (Property 12)
    - **Property 12: Inline Element Missing Warning**
    - **Validates: Requirements 6.2**

- [ ] 7. Checkpoint - Ensure deduplicator and engine tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 8. Context File Reader and Progress Reporter
  - [ ] 8.1 Implement context file reader
    - Create `src/context.ts` with `readContextFile()` function
    - Read file content, detect empty files, return `ContextResult`
    - _Requirements: 7.1, 7.4, 7.5_

  - [ ] 8.2 Implement progress reporter
    - Create `src/progress.ts` with `createProgressReporter()` factory
    - Emit `onStart`, `onSegmentComplete`, `onComplete`, `onWarning` to stderr
    - Display XLIFF version, source/target language, unit counts, context file path on start
    - Report progress based on unique segments (not total units)
    - Display completion summary with success/failure counts and output path
    - _Requirements: 5.1, 5.2, 5.3, 8.3, 8.4_

  - [ ]* 8.3 Write property test: Start Info Display Completeness (Property 10)
    - **Property 10: Start Info Display Completeness**
    - **Validates: Requirements 5.3, 7.3**

  - [ ]* 8.4 Write property test: Completion Summary Completeness (Property 11)
    - **Property 11: Completion Summary Completeness**
    - **Validates: Requirements 5.2, 8.4**

  - [ ]* 8.5 Write property test: Dedup Progress Reporting (Property 15)
    - **Property 15: Dedup Progress Reporting**
    - **Validates: Requirements 8.3**

- [ ] 9. CLI Module and Pipeline Wiring
  - [ ] 9.1 Implement CLI argument parsing and validation
    - Create `src/cli.ts` with `parseArgs()`, `resolveOutputPath()`, and `run()` functions
    - Use `commander` to define `--input`, `--target-language`, `--output`, `--endpoint`, `--model`, `--context` arguments
    - Validate file existence for input and context files
    - Default endpoint to `http://localhost:1234/v1/chat/completions`
    - Default output path to `<input_filename>_translated.<ext>`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

  - [ ]* 9.2 Write property test: Default Output Path Derivation (Property 9)
    - **Property 9: Default Output Path Derivation**
    - **Validates: Requirements 4.3**

  - [ ] 9.3 Wire full pipeline in `run()` function
    - Orchestrate: parse → deduplicate → translate (loop unique segments) → apply results to all units in each group → print → write output
    - Integrate progress reporter throughout pipeline
    - Handle translation failures gracefully: leave target empty, log warning, continue
    - Write final output file
    - _Requirements: 3.1, 3.3, 3.5, 8.2_

  - [ ]* 9.4 Write property test: Output Targets Populated (Property 7)
    - **Property 7: Output Targets Populated**
    - **Validates: Requirements 3.1, 3.3**

  - [ ]* 9.5 Write property test: Deduplicated Translation Consistency (Property 14)
    - **Property 14: Deduplicated Translation Consistency**
    - **Validates: Requirements 8.2**

- [ ] 10. Entry point and build
  - [ ] 10.1 Create entry point and build configuration
    - Create `src/index.ts` as the main entry point that invokes `run()` from `cli.ts`
    - Add `bin` field to `package.json` pointing to compiled entry point
    - Add `build` and `start` scripts to `package.json`
    - _Requirements: 4.1–4.7_

- [ ] 11. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Property tests use `fast-check` arbitraries defined in `tests/generators/`
- Checkpoints ensure incremental validation
- The tool uses TypeScript with `fast-xml-parser`, `commander`, `vitest`, and `fast-check`
