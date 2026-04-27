import { describe, it, expect } from 'vitest';
import { buildPrompt } from '../src/prompt.js';
import type { TranslationRequest } from '../src/types.js';

describe('buildPrompt', () => {
  it('includes source and target language in system prompt', () => {
    const request: TranslationRequest = {
      sourceText: 'Hello world',
      sourceLanguage: 'en',
      targetLanguage: 'fr',
      inlineElements: [],
    };

    const result = buildPrompt(request);

    expect(result.systemPrompt).toContain('from en to fr');
  });

  it('sets userPrompt to the source text', () => {
    const request: TranslationRequest = {
      sourceText: 'Hello world',
      sourceLanguage: 'en',
      targetLanguage: 'fr',
      inlineElements: [],
    };

    const result = buildPrompt(request);

    expect(result.userPrompt).toBe('Hello world');
  });

  it('omits inline element instructions when no inline elements', () => {
    const request: TranslationRequest = {
      sourceText: 'Hello',
      sourceLanguage: 'en',
      targetLanguage: 'de',
      inlineElements: [],
    };

    const result = buildPrompt(request);

    expect(result.systemPrompt).not.toContain('Preserve all XML inline elements');
    expect(result.systemPrompt).not.toContain('Do not translate, modify, or remove any XML tags');
  });

  it('includes inline element instructions when inline elements are present', () => {
    const request: TranslationRequest = {
      sourceText: 'Click <x id="1"/> here',
      sourceLanguage: 'en',
      targetLanguage: 'es',
      inlineElements: [{ tag: 'x', id: '1', rawXml: '<x id="1"/>' }],
    };

    const result = buildPrompt(request);

    expect(result.systemPrompt).toContain('Preserve all XML inline elements exactly as they appear');
    expect(result.systemPrompt).toContain('Do not translate, modify, or remove any XML tags');
  });

  it('omits domain context when not provided', () => {
    const request: TranslationRequest = {
      sourceText: 'Hello',
      sourceLanguage: 'en',
      targetLanguage: 'fr',
      inlineElements: [],
    };

    const result = buildPrompt(request);

    expect(result.systemPrompt).not.toContain('Domain context');
  });

  it('appends domain context when provided', () => {
    const request: TranslationRequest = {
      sourceText: 'Hello',
      sourceLanguage: 'en',
      targetLanguage: 'fr',
      inlineElements: [],
      domainContext: 'Medical terminology document',
    };

    const result = buildPrompt(request);

    expect(result.systemPrompt).toContain('Domain context for this translation:');
    expect(result.systemPrompt).toContain('Medical terminology document');
  });

  it('includes both inline instructions and domain context when both present', () => {
    const request: TranslationRequest = {
      sourceText: 'Click <ph id="1"/> here',
      sourceLanguage: 'en',
      targetLanguage: 'ja',
      inlineElements: [{ tag: 'ph', id: '1', rawXml: '<ph id="1"/>' }],
      domainContext: 'Software UI strings',
    };

    const result = buildPrompt(request);

    expect(result.systemPrompt).toContain('Preserve all XML inline elements');
    expect(result.systemPrompt).toContain('Domain context for this translation:');
    expect(result.systemPrompt).toContain('Software UI strings');
  });
});
