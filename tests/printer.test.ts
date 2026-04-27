import { describe, it, expect } from 'vitest';
import { parseXliff, type ParseResult } from '../src/parser.js';
import { printXliff } from '../src/printer.js';
import type { AppError } from '../src/types.js';

function isAppError(result: ParseResult | AppError): result is AppError {
  return 'kind' in result;
}

// ─── Sample XLIFF Documents ───

const XLIFF_12_SIMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file source-language="en" target-language="fr" datatype="plaintext" original="test.txt">
    <body>
      <trans-unit id="1">
        <source>Hello World</source>
        <target>Bonjour le monde</target>
      </trans-unit>
      <trans-unit id="2">
        <source>Goodbye</source>
      </trans-unit>
    </body>
  </file>
</xliff>`;

const XLIFF_20_SIMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="de">
  <file id="f1">
    <unit id="u1">
      <segment>
        <source>Hello World</source>
        <target>Hallo Welt</target>
      </segment>
    </unit>
    <unit id="u2">
      <segment>
        <source>Goodbye</source>
      </segment>
    </unit>
  </file>
</xliff>`;

const XLIFF_12_NO_TARGET_LANG = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file source-language="en" datatype="plaintext" original="test.txt">
    <body>
      <trans-unit id="1">
        <source>Hello</source>
      </trans-unit>
    </body>
  </file>
</xliff>`;

const XLIFF_20_NO_TARGET_LANG = `<?xml version="1.0" encoding="UTF-8"?>
<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en">
  <file id="f1">
    <unit id="u1">
      <segment>
        <source>Hello</source>
      </segment>
    </unit>
  </file>
</xliff>`;

describe('printXliff', () => {
  describe('basic serialization', () => {
    it('serializes XLIFF 1.2 back to valid XML', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      expect(isAppError(result)).toBe(false);
      if (isAppError(result)) return;

      const output = printXliff(result.document);
      expect(output).toContain('<?xml version="1.0" encoding="UTF-8"?>');
      expect(output).toContain('urn:oasis:names:tc:xliff:document:1.2');
      expect(output).toContain('Hello World');
      expect(output).toContain('Bonjour le monde');
      expect(output).toContain('Goodbye');
    });

    it('serializes XLIFF 2.0 back to valid XML', () => {
      const result = parseXliff(XLIFF_20_SIMPLE);
      expect(isAppError(result)).toBe(false);
      if (isAppError(result)) return;

      const output = printXliff(result.document);
      expect(output).toContain('<?xml version="1.0" encoding="UTF-8"?>');
      expect(output).toContain('urn:oasis:names:tc:xliff:document:2.0');
      expect(output).toContain('Hello World');
      expect(output).toContain('Hallo Welt');
    });

    it('output can be re-parsed successfully', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      const output = printXliff(result.document);
      const reparsed = parseXliff(output);
      expect(isAppError(reparsed)).toBe(false);
      if (isAppError(reparsed)) return;

      expect(reparsed.version).toBe('1.2');
      expect(reparsed.document.translationUnits).toHaveLength(2);
      expect(reparsed.document.translationUnits[0].source.rawContent).toContain('Hello World');
    });
  });

  describe('target-language attribute', () => {
    it('sets target-language on file element for XLIFF 1.2', () => {
      const result = parseXliff(XLIFF_12_NO_TARGET_LANG);
      if (isAppError(result)) return;

      result.document.targetLanguage = 'ja';
      const output = printXliff(result.document);
      expect(output).toContain('target-language="ja"');
    });

    it('preserves existing target-language for XLIFF 1.2', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      const output = printXliff(result.document);
      expect(output).toContain('target-language="fr"');
    });

    it('sets trgLang on xliff element for XLIFF 2.0', () => {
      const result = parseXliff(XLIFF_20_NO_TARGET_LANG);
      if (isAppError(result)) return;

      result.document.targetLanguage = 'fr';
      const output = printXliff(result.document);
      expect(output).toContain('trgLang="fr"');
    });

    it('preserves existing trgLang for XLIFF 2.0', () => {
      const result = parseXliff(XLIFF_20_SIMPLE);
      if (isAppError(result)) return;

      const output = printXliff(result.document);
      expect(output).toContain('trgLang="de"');
    });
  });

  describe('target segment updates', () => {
    it('applies new target content to XLIFF 1.2 units', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      // Set a new target on unit 2 (which had no target)
      result.document.translationUnits[1].target = {
        plainText: 'Au revoir',
        rawContent: 'Au revoir',
        inlineElements: [],
      };

      const output = printXliff(result.document);
      expect(output).toContain('Au revoir');

      // Re-parse and verify
      const reparsed = parseXliff(output);
      if (isAppError(reparsed)) return;
      expect(reparsed.document.translationUnits[1].target?.rawContent).toContain('Au revoir');
    });

    it('overwrites existing target content in XLIFF 1.2', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      // Overwrite unit 1's target
      result.document.translationUnits[0].target = {
        plainText: 'Salut le monde',
        rawContent: 'Salut le monde',
        inlineElements: [],
      };

      const output = printXliff(result.document);
      expect(output).toContain('Salut le monde');
      expect(output).not.toContain('Bonjour le monde');
    });

    it('applies new target content to XLIFF 2.0 units', () => {
      const result = parseXliff(XLIFF_20_SIMPLE);
      if (isAppError(result)) return;

      result.document.translationUnits[1].target = {
        plainText: 'Auf Wiedersehen',
        rawContent: 'Auf Wiedersehen',
        inlineElements: [],
      };

      const output = printXliff(result.document);
      expect(output).toContain('Auf Wiedersehen');

      const reparsed = parseXliff(output);
      if (isAppError(reparsed)) return;
      expect(reparsed.document.translationUnits[1].target?.rawContent).toContain('Auf Wiedersehen');
    });
  });

  describe('round-trip fidelity', () => {
    it('preserves namespaces through round-trip for XLIFF 1.2', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      const output = printXliff(result.document);
      expect(output).toContain('xmlns="urn:oasis:names:tc:xliff:document:1.2"');
    });

    it('preserves namespaces through round-trip for XLIFF 2.0', () => {
      const result = parseXliff(XLIFF_20_SIMPLE);
      if (isAppError(result)) return;

      const output = printXliff(result.document);
      expect(output).toContain('xmlns="urn:oasis:names:tc:xliff:document:2.0"');
    });

    it('round-trip produces equivalent translation units for XLIFF 1.2', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      const output = printXliff(result.document);
      const reparsed = parseXliff(output);
      if (isAppError(reparsed)) return;

      expect(reparsed.document.translationUnits.length).toBe(result.document.translationUnits.length);
      for (let i = 0; i < result.document.translationUnits.length; i++) {
        const orig = result.document.translationUnits[i];
        const rp = reparsed.document.translationUnits[i];
        expect(rp.id).toBe(orig.id);
        expect(rp.source.plainText).toBe(orig.source.plainText);
      }
    });

    it('round-trip produces equivalent translation units for XLIFF 2.0', () => {
      const result = parseXliff(XLIFF_20_SIMPLE);
      if (isAppError(result)) return;

      const output = printXliff(result.document);
      const reparsed = parseXliff(output);
      if (isAppError(reparsed)) return;

      expect(reparsed.document.translationUnits.length).toBe(result.document.translationUnits.length);
      for (let i = 0; i < result.document.translationUnits.length; i++) {
        const orig = result.document.translationUnits[i];
        const rp = reparsed.document.translationUnits[i];
        expect(rp.id).toBe(orig.id);
        expect(rp.source.plainText).toBe(orig.source.plainText);
      }
    });
  });

  describe('does not mutate original document', () => {
    it('does not modify the original rawTree', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      const originalTree = JSON.stringify(result.document.rawTree);
      result.document.targetLanguage = 'ja';
      printXliff(result.document);

      expect(JSON.stringify(result.document.rawTree)).toBe(originalTree);
    });
  });
});
