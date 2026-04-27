import type {
  TranslationEngine,
  TranslationEngineConfig,
  TranslationRequest,
  TranslationResult,
} from './types.js';
import { buildPrompt } from './prompt.js';

interface LmStudioResponse {
  choices?: Array<{
    message?: { content?: string };
    finish_reason?: string;
  }>;
}

const RETRY_DELAYS_MS = [0, 1000, 2000, 4000];

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Extract translated text from the raw LLM content.
 * Strips common preamble patterns the LLM might prepend.
 */
function extractTranslation(raw: string): string {
  let text = raw.trim();

  // Strip common preamble patterns like "Here is the translation:" or "Translation:"
  const preamblePatterns = [
    /^(?:here\s+is\s+the\s+translation\s*[:：]\s*)/i,
    /^(?:translation\s*[:：]\s*)/i,
    /^(?:translated\s+text\s*[:：]\s*)/i,
  ];
  for (const pattern of preamblePatterns) {
    text = text.replace(pattern, '');
  }

  return text.trim();
}

/** Known XLIFF inline element tag names. */
const XLIFF_INLINE_TAGS = new Set(['bpt', 'ept', 'ph', 'x', 'g', 'mrk', 'it', 'sub']);

/**
 * Escape HTML/XML tags in translated text that are NOT legitimate XLIFF inline elements.
 * LLMs sometimes return HTML like <span>, <b>, <br> etc. which would break the XLIFF XML.
 */
function escapeNonInlineTags(text: string, hasInlineElements: boolean): string {
  if (!hasInlineElements) {
    // No inline elements expected — escape all < and >
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // Has inline elements — selectively escape tags that aren't XLIFF inline elements
  return text.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*\/?>/g, (match, tagName) => {
    if (XLIFF_INLINE_TAGS.has(tagName.toLowerCase())) {
      return match; // Keep XLIFF inline elements as-is
    }
    // Escape the angle brackets for non-XLIFF tags
    return match.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  });
}

/**
 * Detect inline elements from the request that are missing in the translated text.
 */
function detectMissingInlineElements(
  request: TranslationRequest,
  translatedText: string,
): string[] {
  const warnings: string[] = [];

  for (const element of request.inlineElements) {
    if (!translatedText.includes(element.rawXml)) {
      warnings.push(
        `Missing inline element <${element.tag}${element.id ? ` id="${element.id}"` : ''}> in translated text`,
      );
    }
  }

  return warnings;
}

export function createTranslationEngine(
  config: TranslationEngineConfig,
): TranslationEngine {
  const maxAttempts = config.maxRetries + 1;

  return {
    async translate(request: TranslationRequest): Promise<TranslationResult> {
      const prompt = buildPrompt(request);
      const model = request.model ?? config.model ?? '';

      const body = JSON.stringify({
        model,
        messages: [
          { role: 'system', content: prompt.systemPrompt },
          { role: 'user', content: prompt.userPrompt },
        ],
        temperature: 0.3,
        stream: false,
      });

      let lastError = '';

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        await delay(RETRY_DELAYS_MS[attempt] ?? 4000);

        try {
          const response = await fetch(config.endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          });

          if (!response.ok) {
            lastError = `HTTP ${response.status}: ${response.statusText}`;
            continue;
          }

          const data = (await response.json()) as LmStudioResponse;

          const content = data?.choices?.[0]?.message?.content;
          if (content == null || content.trim() === '') {
            lastError = 'Empty or missing content in LLM response';
            continue;
          }

          const translatedText = escapeNonInlineTags(
            extractTranslation(content),
            request.inlineElements.length > 0,
          );
          if (translatedText === '') {
            lastError = 'Translated text is empty after extraction';
            continue;
          }

          // Success — check for missing inline elements
          const warnings =
            request.inlineElements.length > 0
              ? detectMissingInlineElements(request, translatedText)
              : [];

          return {
            translatedText,
            success: true,
            ...(warnings.length > 0 ? { warnings } : {}),
          };
        } catch (err: unknown) {
          lastError =
            err instanceof Error ? err.message : 'Unknown network error';
          continue;
        }
      }

      return {
        translatedText: '',
        success: false,
        error: `Translation failed after ${maxAttempts} attempts: ${lastError}`,
      };
    },
  };
}
