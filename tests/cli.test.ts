import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resolveOutputPath, parseArgs, run } from '../src/cli.js';
import * as fs from 'node:fs';
import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';

describe('resolveOutputPath', () => {
  it('returns explicit output path when provided', () => {
    expect(resolveOutputPath('input.xlf', 'custom_output.xlf')).toBe('custom_output.xlf');
  });

  it('inserts _translated before .xlf extension', () => {
    expect(resolveOutputPath('file.xlf')).toBe('file_translated.xlf');
  });

  it('inserts _translated before .xliff extension', () => {
    expect(resolveOutputPath('path/to/doc.xliff')).toBe('path/to/doc_translated.xliff');
  });

  it('handles file with no extension', () => {
    expect(resolveOutputPath('myfile')).toBe('myfile_translated');
  });

  it('handles file with multiple dots', () => {
    expect(resolveOutputPath('my.file.xlf')).toBe('my.file_translated.xlf');
  });

  it('handles deeply nested paths', () => {
    expect(resolveOutputPath('a/b/c/d.xlf')).toBe('a/b/c/d_translated.xlf');
  });
});

describe('parseArgs', () => {
  let tmpDir: string;
  let inputFile: string;
  let contextFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-test-'));
    inputFile = path.join(tmpDir, 'test.xlf');
    contextFile = path.join(tmpDir, 'context.txt');
    fs.writeFileSync(inputFile, '<xliff/>');
    fs.writeFileSync(contextFile, 'domain context');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('parses required arguments', () => {
    const args = parseArgs(['node', 'cli', '--input', inputFile, '--target-language', 'fr']);
    expect(args.input).toBe(inputFile);
    expect(args.targetLanguage).toBe('fr');
    expect(args.endpoint).toBe('http://localhost:1234/v1/chat/completions');
    expect(args.output).toBeUndefined();
    expect(args.model).toBeUndefined();
    expect(args.context).toBeUndefined();
  });

  it('parses all optional arguments', () => {
    const args = parseArgs([
      'node', 'cli',
      '--input', inputFile,
      '--target-language', 'de',
      '--output', '/tmp/out.xlf',
      '--endpoint', 'http://example.com/api',
      '--model', 'my-model',
      '--context', contextFile,
    ]);
    expect(args.input).toBe(inputFile);
    expect(args.targetLanguage).toBe('de');
    expect(args.output).toBe('/tmp/out.xlf');
    expect(args.endpoint).toBe('http://example.com/api');
    expect(args.model).toBe('my-model');
    expect(args.context).toBe(contextFile);
  });

  it('exits with non-zero code when --input is missing', () => {
    const mockExit = vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('exit'); });
    const mockError = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => parseArgs(['node', 'cli', '--target-language', 'fr'])).toThrow('exit');
    expect(mockExit).toHaveBeenCalledWith(1);

    mockExit.mockRestore();
    mockError.mockRestore();
  });

  it('exits with non-zero code when --target-language is missing', () => {
    const mockExit = vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('exit'); });
    const mockError = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => parseArgs(['node', 'cli', '--input', inputFile])).toThrow('exit');
    expect(mockExit).toHaveBeenCalledWith(1);

    mockExit.mockRestore();
    mockError.mockRestore();
  });

  it('exits with non-zero code when input file does not exist', () => {
    const mockExit = vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('exit'); });
    const mockError = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => parseArgs(['node', 'cli', '--input', '/nonexistent/file.xlf', '--target-language', 'fr'])).toThrow('exit');
    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockError).toHaveBeenCalledWith(expect.stringContaining('Input file not found'));

    mockExit.mockRestore();
    mockError.mockRestore();
  });

  it('exits with non-zero code when context file does not exist', () => {
    const mockExit = vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('exit'); });
    const mockError = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => parseArgs([
      'node', 'cli',
      '--input', inputFile,
      '--target-language', 'fr',
      '--context', '/nonexistent/context.txt',
    ])).toThrow('exit');
    expect(mockExit).toHaveBeenCalledWith(1);
    expect(mockError).toHaveBeenCalledWith(expect.stringContaining('Context file not found'));

    mockExit.mockRestore();
    mockError.mockRestore();
  });
});

describe('run', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  const XLIFF_12_SIMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file source-language="en" datatype="plaintext" original="test.txt">
    <body>
      <trans-unit id="1">
        <source>Hello</source>
      </trans-unit>
      <trans-unit id="2">
        <source>World</source>
      </trans-unit>
    </body>
  </file>
</xliff>`;

  const XLIFF_12_DUPLICATES = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file source-language="en" datatype="plaintext" original="test.txt">
    <body>
      <trans-unit id="1">
        <source>Hello</source>
      </trans-unit>
      <trans-unit id="2">
        <source>Hello</source>
      </trans-unit>
      <trans-unit id="3">
        <source>World</source>
      </trans-unit>
    </body>
  </file>
</xliff>`;

  function mockFetchSuccess(translations: Record<string, string>) {
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, options) => {
      const body = JSON.parse((options as { body: string }).body);
      const sourceText = body.messages[1].content as string;
      const translated = translations[sourceText] ?? `[translated] ${sourceText}`;
      return new Response(JSON.stringify({
        choices: [{ message: { content: translated }, finish_reason: 'stop' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
  }

  function mockFetchFailure() {
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response(JSON.stringify({ choices: [{ message: { content: '' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
  }

  it('translates all segments and writes output file', async () => {
    const inputPath = path.join(tmpDir, 'input.xlf');
    const outputPath = path.join(tmpDir, 'output.xlf');
    fs.writeFileSync(inputPath, XLIFF_12_SIMPLE);

    mockFetchSuccess({ 'Hello': 'Bonjour', 'World': 'Monde' });
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run({
      input: inputPath,
      targetLanguage: 'fr',
      output: outputPath,
      endpoint: 'http://localhost:1234/v1/chat/completions',
    });

    const output = await readFile(outputPath, 'utf-8');
    expect(output).toContain('Bonjour');
    expect(output).toContain('Monde');
    expect(output).toContain('target-language');
  });

  it('applies same translation to duplicate segments', async () => {
    const inputPath = path.join(tmpDir, 'input.xlf');
    const outputPath = path.join(tmpDir, 'output.xlf');
    fs.writeFileSync(inputPath, XLIFF_12_DUPLICATES);

    const fetchSpy = mockFetchSuccess({ 'Hello': 'Bonjour', 'World': 'Monde' });
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run({
      input: inputPath,
      targetLanguage: 'fr',
      output: outputPath,
      endpoint: 'http://localhost:1234/v1/chat/completions',
    });

    const output = await readFile(outputPath, 'utf-8');
    // "Hello" appears twice but should only be translated once
    // fetch should be called 2 times (2 unique segments), not 3
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    // Both "Hello" units should have "Bonjour" as target
    const bonjourMatches = output.match(/Bonjour/g);
    expect(bonjourMatches).toHaveLength(2);
  });

  it('handles translation failures gracefully', async () => {
    const inputPath = path.join(tmpDir, 'input.xlf');
    const outputPath = path.join(tmpDir, 'output.xlf');
    fs.writeFileSync(inputPath, XLIFF_12_SIMPLE);

    // Mock fetch to throw network error (no retries with delays needed)
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      throw new Error('Connection refused');
    });
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run({
      input: inputPath,
      targetLanguage: 'fr',
      output: outputPath,
      endpoint: 'http://localhost:1234/v1/chat/completions',
    });

    // Output file should still be written
    expect(fs.existsSync(outputPath)).toBe(true);
    // Warnings should have been logged
    const warnings = stderrSpy.mock.calls
      .map(c => String(c[0]))
      .filter(s => s.includes('Warning:'));
    expect(warnings.length).toBeGreaterThan(0);
  }, 30000);

  it('uses default output path when none specified', async () => {
    const inputPath = path.join(tmpDir, 'input.xlf');
    fs.writeFileSync(inputPath, XLIFF_12_SIMPLE);

    mockFetchSuccess({ 'Hello': 'Bonjour', 'World': 'Monde' });
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run({
      input: inputPath,
      targetLanguage: 'fr',
      endpoint: 'http://localhost:1234/v1/chat/completions',
    });

    const expectedOutput = path.join(tmpDir, 'input_translated.xlf');
    expect(fs.existsSync(expectedOutput)).toBe(true);
  });

  it('reads context file and passes domain context to engine', async () => {
    const inputPath = path.join(tmpDir, 'input.xlf');
    const outputPath = path.join(tmpDir, 'output.xlf');
    const contextPath = path.join(tmpDir, 'context.txt');
    fs.writeFileSync(inputPath, XLIFF_12_SIMPLE);
    fs.writeFileSync(contextPath, 'Medical domain terminology');

    const fetchSpy = mockFetchSuccess({ 'Hello': 'Bonjour', 'World': 'Monde' });
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run({
      input: inputPath,
      targetLanguage: 'fr',
      output: outputPath,
      endpoint: 'http://localhost:1234/v1/chat/completions',
      context: contextPath,
    });

    // Verify context was included in the prompt
    const firstCallBody = JSON.parse((fetchSpy.mock.calls[0][1] as { body: string }).body);
    expect(firstCallBody.messages[0].content).toContain('Medical domain terminology');
  });

  it('warns when context file is empty', async () => {
    const inputPath = path.join(tmpDir, 'input.xlf');
    const outputPath = path.join(tmpDir, 'output.xlf');
    const contextPath = path.join(tmpDir, 'context.txt');
    fs.writeFileSync(inputPath, XLIFF_12_SIMPLE);
    fs.writeFileSync(contextPath, '');

    mockFetchSuccess({ 'Hello': 'Bonjour', 'World': 'Monde' });
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await run({
      input: inputPath,
      targetLanguage: 'fr',
      output: outputPath,
      endpoint: 'http://localhost:1234/v1/chat/completions',
      context: contextPath,
    });

    const warnings = stderrSpy.mock.calls
      .map(c => String(c[0]))
      .filter(s => s.includes('empty'));
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('exits with code 1 on parse error', async () => {
    const inputPath = path.join(tmpDir, 'input.xlf');
    fs.writeFileSync(inputPath, '<not valid xml>>>');

    const mockExit = vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('exit'); });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await expect(run({
      input: inputPath,
      targetLanguage: 'fr',
      endpoint: 'http://localhost:1234/v1/chat/completions',
    })).rejects.toThrow('exit');

    expect(mockExit).toHaveBeenCalledWith(1);
  });
});
