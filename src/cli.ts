import { Command } from 'commander';
import * as fs from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import type { CliArgs, AppError, TranslationRequest } from './types.js';
import { parseXliff } from './parser.js';
import { readContextFile } from './context.js';
import { deduplicateUnits } from './deduplicator.js';
import { createTranslationEngine } from './engine.js';
import { printXliff } from './printer.js';
import { createProgressReporter } from './progress.js';

/**
 * Derives the default output path by inserting `_translated` before the file extension.
 * When an explicit output is provided, returns it as-is.
 */
export function resolveOutputPath(input: string, output?: string): string {
  if (output) {
    return output;
  }
  const ext = path.extname(input);
  const base = input.slice(0, input.length - ext.length);
  return `${base}_translated${ext}`;
}

/**
 * Parses CLI arguments using commander and validates file existence.
 * Exits with non-zero code if required arguments are missing or files don't exist.
 */
export function parseArgs(argv: string[]): CliArgs {
  const program = new Command();

  program
    .name('xliff-translate')
    .description('Translate XLIFF files using a local LLM')
    .requiredOption('--input <path>', 'Path to input XLIFF file')
    .requiredOption('--target-language <code>', 'BCP 47 language code for target language')
    .option('--output <path>', 'Path for output XLIFF file')
    .option('--endpoint <url>', 'LLM API URL', 'http://localhost:1234/v1/chat/completions')
    .option('--model <name>', 'LLM model name')
    .option('--context <path>', 'Path to domain context file');

  program.parse(argv);

  const opts = program.opts();

  // Validate input file existence
  if (!fs.existsSync(opts.input)) {
    console.error(`Error: Input file not found: ${opts.input}`);
    process.exit(1);
  }

  // Validate context file existence if provided
  if (opts.context && !fs.existsSync(opts.context)) {
    console.error(`Error: Context file not found: ${opts.context}`);
    process.exit(1);
  }

  return {
    input: opts.input,
    targetLanguage: opts.targetLanguage,
    output: opts.output,
    endpoint: opts.endpoint,
    model: opts.model,
    context: opts.context,
  };
}

/**
 * Helper to check if a value is an AppError.
 */
function isAppError(value: unknown): value is AppError {
  return typeof value === 'object' && value !== null && 'kind' in value;
}

/**
 * Orchestrates the full translation pipeline:
 * parse → deduplicate → translate → apply results → print → write output.
 */
export async function run(args: CliArgs): Promise<void> {
  const progress = createProgressReporter();

  // 1. Read the input XLIFF file
  const xmlContent = await readFile(args.input, 'utf-8');

  // 2. Parse the XLIFF
  const parseResult = parseXliff(xmlContent);
  if (isAppError(parseResult)) {
    console.error(`Error parsing XLIFF: ${parseResult.kind} - ${'message' in parseResult ? parseResult.message : ''}`);
    process.exit(1);
  }

  const { document } = parseResult;

  // Set target language on the document
  document.targetLanguage = args.targetLanguage;

  // 3. Read context file if provided
  let domainContext: string | undefined;
  if (args.context) {
    const contextResult = await readContextFile(args.context);
    if (contextResult.isEmpty) {
      progress.onWarning('Context file is empty, proceeding without domain context');
    } else {
      domainContext = contextResult.content;
    }
  }

  // 4. Resolve the output path
  const outputPath = resolveOutputPath(args.input, args.output);

  // 5. Deduplicate translation units
  const dedupResult = deduplicateUnits(document.translationUnits);

  // 6. Report start info
  progress.onStart({
    xliffVersion: document.version,
    sourceLanguage: document.sourceLanguage,
    targetLanguage: args.targetLanguage,
    totalUnits: dedupResult.totalUnits,
    uniqueSegments: dedupResult.uniqueCount,
    contextFile: args.context,
  });

  // 7. Create translation engine
  const engine = createTranslationEngine({
    endpoint: args.endpoint,
    model: args.model,
    maxRetries: 3,
    domainContext,
  });

  // 8. Translate each unique segment
  let successCount = 0;
  let failureCount = 0;

  for (let i = 0; i < dedupResult.uniqueSegments.length; i++) {
    const segment = dedupResult.uniqueSegments[i];
    const representativeUnit = document.translationUnits[segment.unitIndices[0]];

    const request: TranslationRequest = {
      sourceText: representativeUnit.source.rawContent,
      sourceLanguage: document.sourceLanguage,
      targetLanguage: args.targetLanguage,
      inlineElements: representativeUnit.source.inlineElements,
      domainContext,
      model: args.model,
    };

    const result = await engine.translate(request);

    if (result.success) {
      successCount++;

      // Apply translated text to all units in this group
      for (const unitIndex of segment.unitIndices) {
        const unit = document.translationUnits[unitIndex];
        const hasInlineElements = unit.source.inlineElements.length > 0;

        unit.target = {
          plainText: result.translatedText,
          rawContent: hasInlineElements ? result.translatedText : result.translatedText,
          inlineElements: [],
        };
      }

      // Log warnings for missing inline elements
      if (result.warnings) {
        for (const warning of result.warnings) {
          progress.onWarning(warning);
        }
      }
    } else {
      failureCount++;
      progress.onWarning(`Translation failed for segment "${segment.sourceText}": ${result.error}`);
    }

    // Report segment progress
    progress.onSegmentComplete(i + 1, dedupResult.uniqueCount, dedupResult.totalUnits);
  }

  // 9. Print the document
  const outputXml = printXliff(document);

  // 10. Write the output file
  await writeFile(outputPath, outputXml, 'utf-8');

  // 11. Report completion
  progress.onComplete({
    totalSegments: dedupResult.totalUnits,
    uniqueSegments: dedupResult.uniqueCount,
    successCount,
    failureCount,
    outputPath,
  });
}
