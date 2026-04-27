import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createTranslationEngine } from '../src/engine.js';
import type { TranslationRequest, TranslationEngineConfig } from '../src/types.js';

function makeRequest(overrides: Partial<TranslationRequest> = {}): TranslationRequest {
  return {
    sourceText: 'Hello world',
    sourceLanguage: 'en',
    targetLanguage: 'fr',
    inlineElements: [],
    ...overrides,
  };
}

function makeConfig(overrides: Partial<TranslationEngineConfig> = {}): TranslationEngineConfig {
  return {
    endpoint: 'http://localhost:1234/v1/chat/completions',
    maxRetries: 3,
    ...overrides,
  };
}

function mockFetchResponse(content: string, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: async () => ({
      choices: [{ message: { content }, finish_reason: 'stop' }],
    }),
  } as unknown as Response;
}

describe('createTranslationEngine', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should return translated text on successful response', async () => {
    fetchSpy.mockResolvedValueOnce(mockFetchResponse('Bonjour le monde'));

    const engine = createTranslationEngine(makeConfig());
    const result = await engine.translate(makeRequest());

    expect(result.success).toBe(true);
    expect(result.translatedText).toBe('Bonjour le monde');
    expect(result.error).toBeUndefined();
  });

  it('should strip preamble from LLM response', async () => {
    fetchSpy.mockResolvedValueOnce(
      mockFetchResponse('Here is the translation: Bonjour le monde'),
    );

    const engine = createTranslationEngine(makeConfig());
    const result = await engine.translate(makeRequest());

    expect(result.success).toBe(true);
    expect(result.translatedText).toBe('Bonjour le monde');
  });

  it('should strip "Translation:" preamble', async () => {
    fetchSpy.mockResolvedValueOnce(
      mockFetchResponse('Translation: Bonjour le monde'),
    );

    const engine = createTranslationEngine(makeConfig());
    const result = await engine.translate(makeRequest());

    expect(result.success).toBe(true);
    expect(result.translatedText).toBe('Bonjour le monde');
  });

  it('should use model from request over config', async () => {
    fetchSpy.mockResolvedValueOnce(mockFetchResponse('Hola mundo'));

    const engine = createTranslationEngine(makeConfig({ model: 'config-model' }));
    await engine.translate(makeRequest({ model: 'request-model' }));

    const callBody = JSON.parse(fetchSpy.mock.calls[0][1]!.body as string);
    expect(callBody.model).toBe('request-model');
  });

  it('should use model from config when request has none', async () => {
    fetchSpy.mockResolvedValueOnce(mockFetchResponse('Hola mundo'));

    const engine = createTranslationEngine(makeConfig({ model: 'config-model' }));
    await engine.translate(makeRequest({ model: undefined }));

    const callBody = JSON.parse(fetchSpy.mock.calls[0][1]!.body as string);
    expect(callBody.model).toBe('config-model');
  });

  it('should send correct request format to LM Studio', async () => {
    fetchSpy.mockResolvedValueOnce(mockFetchResponse('Bonjour'));

    const engine = createTranslationEngine(makeConfig({ model: 'test-model' }));
    await engine.translate(makeRequest());

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://localhost:1234/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const callBody = JSON.parse(fetchSpy.mock.calls[0][1]!.body as string);
    expect(callBody.temperature).toBe(0.3);
    expect(callBody.stream).toBe(false);
    expect(callBody.messages).toHaveLength(2);
    expect(callBody.messages[0].role).toBe('system');
    expect(callBody.messages[1].role).toBe('user');
  });

  it('should retry on network error and succeed', async () => {
    vi.useFakeTimers();
    fetchSpy
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce(mockFetchResponse('Bonjour'));

    const engine = createTranslationEngine(makeConfig({ maxRetries: 3 }));
    const translatePromise = engine.translate(makeRequest());
    await vi.advanceTimersByTimeAsync(2000);
    const result = await translatePromise;

    expect(result.success).toBe(true);
    expect(result.translatedText).toBe('Bonjour');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('should retry on non-2xx status and succeed', async () => {
    vi.useFakeTimers();
    fetchSpy
      .mockResolvedValueOnce(mockFetchResponse('', 500))
      .mockResolvedValueOnce(mockFetchResponse('Bonjour'));

    const engine = createTranslationEngine(makeConfig({ maxRetries: 3 }));
    const translatePromise = engine.translate(makeRequest());
    await vi.advanceTimersByTimeAsync(2000);
    const result = await translatePromise;

    expect(result.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('should retry on empty content and succeed', async () => {
    vi.useFakeTimers();
    const emptyResponse = {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({
        choices: [{ message: { content: '' }, finish_reason: 'stop' }],
      }),
    } as unknown as Response;

    fetchSpy
      .mockResolvedValueOnce(emptyResponse)
      .mockResolvedValueOnce(mockFetchResponse('Bonjour'));

    const engine = createTranslationEngine(makeConfig({ maxRetries: 3 }));
    const translatePromise = engine.translate(makeRequest());
    await vi.advanceTimersByTimeAsync(2000);
    const result = await translatePromise;

    expect(result.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('should retry on missing choices and succeed', async () => {
    vi.useFakeTimers();
    const noChoicesResponse = {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({}),
    } as unknown as Response;

    fetchSpy
      .mockResolvedValueOnce(noChoicesResponse)
      .mockResolvedValueOnce(mockFetchResponse('Bonjour'));

    const engine = createTranslationEngine(makeConfig({ maxRetries: 3 }));
    const translatePromise = engine.translate(makeRequest());
    await vi.advanceTimersByTimeAsync(2000);
    const result = await translatePromise;

    expect(result.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('should fail after exhausting all retries (4 total attempts)', async () => {
    vi.useFakeTimers();
    fetchSpy.mockRejectedValue(new Error('ECONNREFUSED'));

    const engine = createTranslationEngine(makeConfig({ maxRetries: 3 }));
    const translatePromise = engine.translate(makeRequest());

    // Advance through all retry delays
    await vi.advanceTimersByTimeAsync(10000);

    const result = await translatePromise;

    expect(result.success).toBe(false);
    expect(result.translatedText).toBe('');
    expect(result.error).toContain('Translation failed after 4 attempts');
    expect(result.error).toContain('ECONNREFUSED');
    expect(fetchSpy).toHaveBeenCalledTimes(4);
    vi.useRealTimers();
  });

  it('should fail after exhausting retries with maxRetries=0 (1 attempt)', async () => {
    fetchSpy.mockRejectedValue(new Error('ECONNREFUSED'));

    const engine = createTranslationEngine(makeConfig({ maxRetries: 0 }));
    const result = await engine.translate(makeRequest());

    expect(result.success).toBe(false);
    expect(result.error).toContain('Translation failed after 1 attempts');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('should detect missing inline elements and return warnings', async () => {
    fetchSpy.mockResolvedValueOnce(
      mockFetchResponse('Bonjour le monde'),
    );

    const engine = createTranslationEngine(makeConfig());
    const result = await engine.translate(
      makeRequest({
        sourceText: 'Hello <bpt id="1">bold</bpt> world',
        inlineElements: [
          { tag: 'bpt', id: '1', rawXml: '<bpt id="1">' },
          { tag: 'ept', rawXml: '</ept>' },
        ],
      }),
    );

    expect(result.success).toBe(true);
    expect(result.warnings).toBeDefined();
    expect(result.warnings!.length).toBe(2);
    expect(result.warnings![0]).toContain('bpt');
    expect(result.warnings![1]).toContain('ept');
  });

  it('should not return warnings when all inline elements are preserved', async () => {
    fetchSpy.mockResolvedValueOnce(
      mockFetchResponse('Bonjour <bpt id="1">gras</bpt> monde'),
    );

    const engine = createTranslationEngine(makeConfig());
    const result = await engine.translate(
      makeRequest({
        sourceText: 'Hello <bpt id="1">bold</bpt> world',
        inlineElements: [
          { tag: 'bpt', id: '1', rawXml: '<bpt id="1">' },
          { tag: '/bpt', rawXml: '</bpt>' },
        ],
      }),
    );

    expect(result.success).toBe(true);
    expect(result.warnings).toBeUndefined();
  });

  it('should escape HTML tags in translation when no inline elements', async () => {
    fetchSpy.mockResolvedValueOnce(
      mockFetchResponse('<span class="bold">Bonjour</span> le monde'),
    );

    const engine = createTranslationEngine(makeConfig());
    const result = await engine.translate(makeRequest());

    expect(result.success).toBe(true);
    expect(result.translatedText).not.toContain('<span');
    expect(result.translatedText).toContain('&lt;span');
    expect(result.translatedText).toContain('&gt;');
  });

  it('should escape HTML tags but preserve XLIFF inline elements', async () => {
    fetchSpy.mockResolvedValueOnce(
      mockFetchResponse('<b>Bonjour</b> <bpt id="1">gras</bpt> monde'),
    );

    const engine = createTranslationEngine(makeConfig());
    const result = await engine.translate(
      makeRequest({
        inlineElements: [{ tag: 'bpt', id: '1', rawXml: '<bpt id="1">' }],
      }),
    );

    expect(result.success).toBe(true);
    // <b> should be escaped
    expect(result.translatedText).toContain('&lt;b&gt;');
    // <bpt> should be preserved
    expect(result.translatedText).toContain('<bpt id="1">');
  });

  it('should escape ampersands in plain text translations', async () => {
    fetchSpy.mockResolvedValueOnce(mockFetchResponse('Tom & Jerry'));

    const engine = createTranslationEngine(makeConfig());
    const result = await engine.translate(makeRequest());

    expect(result.success).toBe(true);
    expect(result.translatedText).toBe('Tom &amp; Jerry');
  });
});
