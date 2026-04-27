import { describe, it, expect } from 'vitest';
import { detectVersion, parseXliff, type ParseResult } from '../src/parser.js';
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

const XLIFF_12_WITH_INLINE = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file source-language="en" datatype="plaintext" original="test.txt">
    <body>
      <trans-unit id="1">
        <source>Click <bpt id="1">&lt;b&gt;</bpt>here<ept id="1">&lt;/b&gt;</ept> to continue</source>
      </trans-unit>
      <trans-unit id="2">
        <source>Press <x id="1"/> to start</source>
      </trans-unit>
    </body>
  </file>
</xliff>`;

const XLIFF_12_WITH_GROUPS = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file source-language="en" datatype="plaintext" original="test.txt">
    <body>
      <group id="g1">
        <trans-unit id="1">
          <source>Nested unit</source>
        </trans-unit>
      </group>
      <trans-unit id="2">
        <source>Top level unit</source>
      </trans-unit>
    </body>
  </file>
</xliff>`;

const MALFORMED_XML = `<?xml version="1.0"?>
<xliff>
  <unclosed>
`;

const NON_XLIFF_XML = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <body><p>Not XLIFF</p></body>
</html>`;

// ─── detectVersion Tests ───

describe('detectVersion', () => {
  it('detects XLIFF 1.2 by namespace', () => {
    expect(detectVersion(XLIFF_12_SIMPLE)).toBe('1.2');
  });

  it('detects XLIFF 2.0 by namespace', () => {
    expect(detectVersion(XLIFF_20_SIMPLE)).toBe('2.0');
  });

  it('throws for non-XLIFF content', () => {
    expect(() => detectVersion(NON_XLIFF_XML)).toThrow('No recognized XLIFF namespace found');
  });

  it('throws for plain text', () => {
    expect(() => detectVersion('just some text')).toThrow();
  });
});

// ─── parseXliff Tests ───

describe('parseXliff', () => {
  describe('XLIFF 1.2', () => {
    it('parses a simple XLIFF 1.2 document', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      expect(isAppError(result)).toBe(false);
      if (isAppError(result)) return;

      expect(result.version).toBe('1.2');
      expect(result.sourceLanguage).toBe('en');
      expect(result.document.targetLanguage).toBe('fr');
      expect(result.document.translationUnits).toHaveLength(2);
    });

    it('extracts translation unit IDs', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      expect(result.document.translationUnits[0].id).toBe('1');
      expect(result.document.translationUnits[1].id).toBe('2');
    });

    it('extracts source and target content', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      const unit1 = result.document.translationUnits[0];
      expect(unit1.source.rawContent).toContain('Hello World');
      expect(unit1.target?.rawContent).toContain('Bonjour le monde');

      const unit2 = result.document.translationUnits[1];
      expect(unit2.source.rawContent).toContain('Goodbye');
      expect(unit2.target).toBeUndefined();
    });

    it('extracts attributes on trans-unit', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      expect(result.document.translationUnits[0].attributes['id']).toBe('1');
    });

    it('builds treePath for each unit', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      for (const unit of result.document.translationUnits) {
        expect(unit.treePath.length).toBeGreaterThan(0);
        expect(unit.treePath[unit.treePath.length - 1]).toBe('trans-unit');
      }
    });

    it('handles inline elements', () => {
      const result = parseXliff(XLIFF_12_WITH_INLINE);
      if (isAppError(result)) return;

      const unit1 = result.document.translationUnits[0];
      expect(unit1.source.inlineElements.length).toBeGreaterThan(0);
      const tags = unit1.source.inlineElements.map(e => e.tag);
      expect(tags).toContain('bpt');
      expect(tags).toContain('ept');

      const unit2 = result.document.translationUnits[1];
      const xElem = unit2.source.inlineElements.find(e => e.tag === 'x');
      expect(xElem).toBeDefined();
      expect(xElem?.id).toBe('1');
    });

    it('strips inline elements for plainText', () => {
      const result = parseXliff(XLIFF_12_WITH_INLINE);
      if (isAppError(result)) return;

      const unit2 = result.document.translationUnits[1];
      expect(unit2.source.plainText).toContain('Press');
      expect(unit2.source.plainText).toContain('to start');
      expect(unit2.source.plainText).not.toContain('<x');
    });

    it('handles groups with nested trans-units', () => {
      const result = parseXliff(XLIFF_12_WITH_GROUPS);
      if (isAppError(result)) return;

      expect(result.document.translationUnits).toHaveLength(2);
      expect(result.document.translationUnits[0].source.rawContent).toContain('Nested unit');
      expect(result.document.translationUnits[1].source.rawContent).toContain('Top level unit');
    });

    it('preserves XML declaration', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      expect(result.document.rawXmlDeclaration).toBe('<?xml version="1.0" encoding="UTF-8"?>');
    });

    it('preserves rawTree for serialization', () => {
      const result = parseXliff(XLIFF_12_SIMPLE);
      if (isAppError(result)) return;

      expect(result.document.rawTree).toBeDefined();
    });
  });

  describe('XLIFF 2.0', () => {
    it('parses a simple XLIFF 2.0 document', () => {
      const result = parseXliff(XLIFF_20_SIMPLE);
      expect(isAppError(result)).toBe(false);
      if (isAppError(result)) return;

      expect(result.version).toBe('2.0');
      expect(result.sourceLanguage).toBe('en');
      expect(result.document.targetLanguage).toBe('de');
      expect(result.document.translationUnits).toHaveLength(2);
    });

    it('extracts unit IDs from XLIFF 2.0', () => {
      const result = parseXliff(XLIFF_20_SIMPLE);
      if (isAppError(result)) return;

      expect(result.document.translationUnits[0].id).toBe('u1');
      expect(result.document.translationUnits[1].id).toBe('u2');
    });

    it('extracts source and target from segments', () => {
      const result = parseXliff(XLIFF_20_SIMPLE);
      if (isAppError(result)) return;

      const unit1 = result.document.translationUnits[0];
      expect(unit1.source.rawContent).toContain('Hello World');
      expect(unit1.target?.rawContent).toContain('Hallo Welt');
    });

    it('builds treePath ending with segment', () => {
      const result = parseXliff(XLIFF_20_SIMPLE);
      if (isAppError(result)) return;

      for (const unit of result.document.translationUnits) {
        expect(unit.treePath.length).toBeGreaterThan(0);
        expect(unit.treePath[unit.treePath.length - 1]).toBe('segment');
      }
    });

    it('handles XLIFF 2.0 with inline elements', () => {
      const xliff20Inline = `<?xml version="1.0" encoding="UTF-8"?>
<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en">
  <file id="f1">
    <unit id="u1">
      <segment>
        <source>Click <ph id="1">&lt;b&gt;</ph>here<ph id="2">&lt;/b&gt;</ph></source>
      </segment>
    </unit>
  </file>
</xliff>`;

      const result = parseXliff(xliff20Inline);
      if (isAppError(result)) return;

      const unit = result.document.translationUnits[0];
      expect(unit.source.inlineElements.length).toBeGreaterThan(0);
      expect(unit.source.inlineElements[0].tag).toBe('ph');
    });
  });

  describe('Error handling', () => {
    it('returns invalid_xml for malformed XML', () => {
      const result = parseXliff(MALFORMED_XML);
      expect(isAppError(result)).toBe(true);
      if (!isAppError(result)) return;

      expect(result.kind).toBe('invalid_xml');
      expect(result.message).toBeTruthy();
    });

    it('returns invalid_xml for empty string', () => {
      const result = parseXliff('');
      expect(isAppError(result)).toBe(true);
      if (!isAppError(result)) return;

      expect(result.kind).toBe('invalid_xml');
    });

    it('returns unsupported_xliff for non-XLIFF XML', () => {
      const result = parseXliff(NON_XLIFF_XML);
      expect(isAppError(result)).toBe(true);
      if (!isAppError(result)) return;

      expect(result.kind).toBe('unsupported_xliff');
      expect(result.detectedRoot).toBe('html');
    });

    it('parses XLIFF 1.0 without namespace as 1.2-compatible', () => {
      const noNsXliff = `<?xml version="1.0"?>
<xliff version="1.0">
  <file source-language="en">
    <body>
      <trans-unit id="1">
        <source>Hello</source>
      </trans-unit>
    </body>
  </file>
</xliff>`;
      const result = parseXliff(noNsXliff);
      expect(isAppError(result)).toBe(false);
      if (isAppError(result)) return;

      expect(result.version).toBe('1.2');
      expect(result.document.translationUnits).toHaveLength(1);
      expect(result.document.translationUnits[0].source.rawContent).toContain('Hello');
    });

    it('returns invalid_xml for random text', () => {
      const result = parseXliff('this is not xml at all < > &');
      expect(isAppError(result)).toBe(true);
      if (!isAppError(result)) return;

      expect(result.kind).toBe('invalid_xml');
    });
  });
});
