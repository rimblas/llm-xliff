# XLIFF Translation Tool

A CLI tool that translates XLIFF files using a **local** LLM (via [LM Studio](https://lmstudio.ai/)).

Supports XLIFF 1.0, 1.2, and 2.0/2.1 files. Preserves XML structure, inline markup, comments, and attributes. Deduplicates identical segments to minimize LLM calls.

This utility has been particularly useful for translating Oracle APEX applications into diverse languages using a local LLM, without the need to burn through cloud tokens.

## How It Works

1. Parses the input XLIFF file and detects the version
2. Deduplicates identical source segments
3. Translates each unique segment via the LLM (with retry logic)
4. Applies translations to all matching units
5. Writes the translated XLIFF preserving original structure

## Usage

```bash
# After building
node dist/index.js --input <file.xlf> --target-language <lang-code>

# Or link globally
npm link
xliff-translate --input <file.xlf> --target-language <lang-code>
```

### Arguments

| Argument | Required | Default | Description |
|----------|----------|---------|-------------|
| `--input` | Yes | — | Path to input XLIFF file |
| `--target-language` | Yes | — | BCP 47 target language code (e.g., `es`, `fr`, `de`) |
| `--output` | No | `<input>_translated.<ext>` | Output file path |
| `--endpoint` | No | `http://localhost:1234/v1/chat/completions` | LLM API endpoint |
| `--model` | No | LM Studio's loaded model | Model name to use |
| `--context` | No | — | Path to a domain context file for better translations |

### Examples

```bash
# Translate to Spanish using default LM Studio endpoint
node dist/index.js --input samples/f200_10201_en_es_1.xlf --target-language es

# Specify output path and model
node dist/index.js --input samples/f200_10201_en_es_1.xlf --target-language es \
  --output output/translated.xlf --model "qwen2.5-7b-instruct"

# With domain context
node dist/index.js --input samples/f200_10201_en_es_1.xlf --target-language es \
  --context context/golf-app.txt

# Run TS code directly
npx tsx src/index.ts --input samples/f200_10202_p2_en_fr.xlf --output samples/demo.xlf \
  --target-language fr --context context/WMGT.txt

```

### Context File

You can provide a plain text file describing the domain of your content. This helps the LLM produce more accurate, contextually appropriate translations.

Example `context/golf-app.txt`:
```
This is a golf scoring application. Translate using golf terminology.
"Course" refers to a golf course, "Strokes" refers to golf strokes,
"Round" refers to a round of golf.
```

# Installation and Config

## Install

```bash
npm install
```

## Build

```bash
npm run build
```

## Test

```bash
npm test
```

## Development

```bash
# Run tests
npm test

# Build
npm run build

# Run directly with ts-node/tsx (no build needed)
npx tsx src/index.ts --input samples/f200_10201_en_es_1.xlf --target-language es
```


## Prerequisites

- Node.js 18+
- [LM Studio](https://lmstudio.ai/) running locally with a model loaded and the local server started
