import { describe, it, expect, afterEach } from 'vitest';
import { readContextFile } from '../src/context.js';
import { writeFile, unlink, mkdir } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';

describe('readContextFile', () => {
  const tempDir = tmpdir();
  const tempFiles: string[] = [];

  async function createTempFile(name: string, content: string): Promise<string> {
    const filePath = join(tempDir, `context-test-${Date.now()}-${name}`);
    await writeFile(filePath, content, 'utf-8');
    tempFiles.push(filePath);
    return filePath;
  }

  afterEach(async () => {
    for (const f of tempFiles) {
      try { await unlink(f); } catch {}
    }
    tempFiles.length = 0;
  });

  it('reads file content and returns it', async () => {
    const path = await createTempFile('domain.txt', 'Medical terminology context');
    const result = await readContextFile(path);
    expect(result.content).toBe('Medical terminology context');
    expect(result.isEmpty).toBe(false);
  });

  it('detects empty file', async () => {
    const path = await createTempFile('empty.txt', '');
    const result = await readContextFile(path);
    expect(result.content).toBe('');
    expect(result.isEmpty).toBe(true);
  });

  it('detects whitespace-only file as empty', async () => {
    const path = await createTempFile('whitespace.txt', '   \n\t  \n  ');
    const result = await readContextFile(path);
    expect(result.content).toBe('   \n\t  \n  ');
    expect(result.isEmpty).toBe(true);
  });

  it('throws when file does not exist', async () => {
    await expect(readContextFile('/nonexistent/path/file.txt')).rejects.toThrow();
  });

  it('preserves full content including whitespace', async () => {
    const content = '  Leading and trailing spaces  \n\nWith blank lines\n';
    const path = await createTempFile('spaces.txt', content);
    const result = await readContextFile(path);
    expect(result.content).toBe(content);
    expect(result.isEmpty).toBe(false);
  });
});
