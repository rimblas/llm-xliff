import type { TranslationRequest, PromptTemplate } from './types.js';

export function buildPrompt(request: TranslationRequest): PromptTemplate {
  let systemPrompt =
    `You are a technical writer, multilingual translator. ` +
    `Translate the following text, taken from an XLIFF from ${request.sourceLanguage} to ${request.targetLanguage}.\n` +
    `Return ONLY the translated text, without any explanation, preamble, or additional commentary.`;

    //
  if (request.inlineElements.length > 0) {
    systemPrompt +=
      `\nPreserve all XML inline elements exactly as they appear (e.g., <bpt id="1">, </ept>, <ph id="2"/>, <x id="3"/>).` +
      `\nPRESERVE HTML and escaped HTML, like \`&lt;span class="hightlight">Player&lt;/span>\` it should remain as-is` +
      `\nPRESERVE and NEVER translate, modify, or remove programming, substitution tokens:\n - Uppercase words surrounded by quotes "CLEAR_BUTTON".` +
      `\n- Uppercase words surrounded by hashes like #PLAYER_NAME# or #RANK_NAME#` +
      `\nNEVER translate code or SQL queries.`;
  }

  if (request.domainContext) {
    systemPrompt += `\nDomain context for this translation:\n${request.domainContext}`;
  }

  return {
    systemPrompt,
    userPrompt: request.sourceText,
  };
}
