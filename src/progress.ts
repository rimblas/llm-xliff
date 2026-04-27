import type { ProgressReporter, TranslationStartInfo, TranslationSummary } from './types.js';

export function createProgressReporter(): ProgressReporter {
  return {
    onStart(info: TranslationStartInfo): void {
      process.stderr.write(`\nXLIFF Version: ${info.xliffVersion}\n`);
      process.stderr.write(`Source Language: ${info.sourceLanguage}\n`);
      process.stderr.write(`Target Language: ${info.targetLanguage}\n`);
      process.stderr.write(`Total Units: ${info.totalUnits}\n`);
      process.stderr.write(`Unique Segments: ${info.uniqueSegments}\n`);
      if (info.contextFile) {
        process.stderr.write(`Context File: ${info.contextFile}\n`);
      }
      process.stderr.write('\n');
    },

    onSegmentComplete(current: number, total: number, totalUnits: number): void {
      process.stderr.write(
        `Translating unique segment ${current} of ${total} (${totalUnits} total units)\n`
      );
    },

    onComplete(summary: TranslationSummary): void {
      process.stderr.write('\nTranslation complete.\n');
      process.stderr.write(`Total Segments: ${summary.totalSegments}\n`);
      process.stderr.write(`Unique Segments: ${summary.uniqueSegments}\n`);
      process.stderr.write(`Succeeded: ${summary.successCount}\n`);
      process.stderr.write(`Failed: ${summary.failureCount}\n`);
      process.stderr.write(`Output: ${summary.outputPath}\n`);
    },

    onWarning(message: string): void {
      process.stderr.write(`Warning: ${message}\n`);
    },
  };
}
