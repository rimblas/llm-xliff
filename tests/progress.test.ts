import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createProgressReporter } from '../src/progress.js';
import type { TranslationStartInfo, TranslationSummary } from '../src/types.js';

describe('createProgressReporter', () => {
  let stderrSpy: ReturnType<typeof vi.spyOn>;
  let output: string;

  beforeEach(() => {
    output = '';
    stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: any) => {
      output += String(chunk);
      return true;
    });
  });

  afterEach(() => {
    stderrSpy.mockRestore();
  });

  describe('onStart', () => {
    it('displays XLIFF version, languages, unit counts', () => {
      const reporter = createProgressReporter();
      const info: TranslationStartInfo = {
        xliffVersion: '1.2',
        sourceLanguage: 'en',
        targetLanguage: 'fr',
        totalUnits: 120,
        uniqueSegments: 80,
      };

      reporter.onStart(info);

      expect(output).toContain('XLIFF Version: 1.2');
      expect(output).toContain('Source Language: en');
      expect(output).toContain('Target Language: fr');
      expect(output).toContain('Total Units: 120');
      expect(output).toContain('Unique Segments: 80');
    });

    it('displays context file path when provided', () => {
      const reporter = createProgressReporter();
      const info: TranslationStartInfo = {
        xliffVersion: '2.0',
        sourceLanguage: 'en',
        targetLanguage: 'de',
        totalUnits: 50,
        uniqueSegments: 40,
        contextFile: '/path/to/context.txt',
      };

      reporter.onStart(info);

      expect(output).toContain('Context File: /path/to/context.txt');
    });

    it('does not display context file line when not provided', () => {
      const reporter = createProgressReporter();
      const info: TranslationStartInfo = {
        xliffVersion: '1.2',
        sourceLanguage: 'en',
        targetLanguage: 'es',
        totalUnits: 10,
        uniqueSegments: 8,
      };

      reporter.onStart(info);

      expect(output).not.toContain('Context File');
    });
  });

  describe('onSegmentComplete', () => {
    it('reports progress based on unique segments', () => {
      const reporter = createProgressReporter();

      reporter.onSegmentComplete(3, 80, 120);

      expect(output).toContain('Translating unique segment 3 of 80 (120 total units)');
    });
  });

  describe('onComplete', () => {
    it('displays completion summary with all fields', () => {
      const reporter = createProgressReporter();
      const summary: TranslationSummary = {
        totalSegments: 120,
        uniqueSegments: 80,
        successCount: 78,
        failureCount: 2,
        outputPath: '/output/translated.xlf',
      };

      reporter.onComplete(summary);

      expect(output).toContain('Translation complete');
      expect(output).toContain('Total Segments: 120');
      expect(output).toContain('Unique Segments: 80');
      expect(output).toContain('Succeeded: 78');
      expect(output).toContain('Failed: 2');
      expect(output).toContain('Output: /output/translated.xlf');
    });
  });

  describe('onWarning', () => {
    it('displays warning message to stderr', () => {
      const reporter = createProgressReporter();

      reporter.onWarning('Missing inline element <ph id="1"/> in unit tu-5');

      expect(output).toContain('Warning: Missing inline element <ph id="1"/> in unit tu-5');
    });
  });

  it('all output goes to stderr (not stdout)', () => {
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const reporter = createProgressReporter();

    reporter.onStart({
      xliffVersion: '1.2',
      sourceLanguage: 'en',
      targetLanguage: 'fr',
      totalUnits: 10,
      uniqueSegments: 5,
    });
    reporter.onSegmentComplete(1, 5, 10);
    reporter.onComplete({
      totalSegments: 10,
      uniqueSegments: 5,
      successCount: 5,
      failureCount: 0,
      outputPath: 'out.xlf',
    });
    reporter.onWarning('test warning');

    expect(stdoutSpy).not.toHaveBeenCalled();
    expect(stderrSpy).toHaveBeenCalled();

    stdoutSpy.mockRestore();
  });
});
