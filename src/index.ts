#!/usr/bin/env node
import { parseArgs, run } from './cli.js';

const args = parseArgs(process.argv);
run(args).catch((error: unknown) => {
  console.error('Unhandled error:', error instanceof Error ? error.message : error);
  process.exit(1);
});
