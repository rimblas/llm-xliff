import { readFile } from 'fs/promises';
import type { ContextResult } from './types.js';

export async function readContextFile(path: string): Promise<ContextResult> {
  const content = await readFile(path, 'utf-8');
  return {
    content,
    isEmpty: content.trim().length === 0,
  };
}
