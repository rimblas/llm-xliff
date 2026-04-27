import { describe, it, expect } from 'vitest';
import { deduplicateUnits, computeInlineFingerprint } from '../src/deduplicator';
import type { TranslationUnit } from '../src/types';

function makeUnit(
  id: string,
  plainText: string,
  inlineElements: { tag: string; id?: string; rawXml: string }[] = [],
): TranslationUnit {
  return {
    id,
    source: {
      plainText,
      rawContent: plainText,
      inlineElements,
    },
    attributes: {},
    treePath: [],
  };
}

describe('computeInlineFingerprint', () => {
  it('returns empty string for units with no inline elements', () => {
    const unit = makeUnit('1', 'Hello');
    expect(computeInlineFingerprint(unit)).toBe('');
  });

  it('includes tag name and id for each inline element', () => {
    const unit = makeUnit('1', 'Hello', [
      { tag: 'bpt', id: '1', rawXml: '<bpt id="1">' },
      { tag: 'ept', id: '1', rawXml: '</ept>' },
    ]);
    expect(computeInlineFingerprint(unit)).toBe('bpt:1|ept:1');
  });

  it('handles elements without ids', () => {
    const unit = makeUnit('1', 'Hello', [
      { tag: 'ph', rawXml: '<ph/>' },
    ]);
    expect(computeInlineFingerprint(unit)).toBe('ph');
  });

  it('preserves element order in fingerprint', () => {
    const unitA = makeUnit('1', 'Hello', [
      { tag: 'bpt', id: '1', rawXml: '<bpt id="1">' },
      { tag: 'ph', id: '2', rawXml: '<ph id="2"/>' },
    ]);
    const unitB = makeUnit('2', 'Hello', [
      { tag: 'ph', id: '2', rawXml: '<ph id="2"/>' },
      { tag: 'bpt', id: '1', rawXml: '<bpt id="1">' },
    ]);
    expect(computeInlineFingerprint(unitA)).not.toBe(computeInlineFingerprint(unitB));
  });
});

describe('deduplicateUnits', () => {
  it('returns empty result for empty input', () => {
    const result = deduplicateUnits([]);
    expect(result.uniqueSegments).toEqual([]);
    expect(result.totalUnits).toBe(0);
    expect(result.uniqueCount).toBe(0);
  });

  it('groups units with identical plainText and no inline elements', () => {
    const units = [
      makeUnit('1', 'Hello'),
      makeUnit('2', 'Hello'),
      makeUnit('3', 'World'),
    ];
    const result = deduplicateUnits(units);
    expect(result.totalUnits).toBe(3);
    expect(result.uniqueCount).toBe(2);
    expect(result.uniqueSegments).toHaveLength(2);

    const helloGroup = result.uniqueSegments.find((s) => s.sourceText === 'Hello');
    expect(helloGroup?.unitIndices).toEqual([0, 1]);

    const worldGroup = result.uniqueSegments.find((s) => s.sourceText === 'World');
    expect(worldGroup?.unitIndices).toEqual([2]);
  });

  it('separates units with same text but different inline elements', () => {
    const units = [
      makeUnit('1', 'Click here', [{ tag: 'bpt', id: '1', rawXml: '<bpt id="1">' }]),
      makeUnit('2', 'Click here', [{ tag: 'ph', id: '2', rawXml: '<ph id="2"/>' }]),
    ];
    const result = deduplicateUnits(units);
    expect(result.uniqueCount).toBe(2);
    expect(result.uniqueSegments[0].unitIndices).toEqual([0]);
    expect(result.uniqueSegments[1].unitIndices).toEqual([1]);
  });

  it('groups units with same text and same inline elements', () => {
    const inline = [{ tag: 'ph', id: '1', rawXml: '<ph id="1"/>' }];
    const units = [
      makeUnit('1', 'Save', inline),
      makeUnit('2', 'Save', inline),
    ];
    const result = deduplicateUnits(units);
    expect(result.uniqueCount).toBe(1);
    expect(result.uniqueSegments[0].unitIndices).toEqual([0, 1]);
  });

  it('treats all unique units as separate groups', () => {
    const units = [
      makeUnit('1', 'Alpha'),
      makeUnit('2', 'Beta'),
      makeUnit('3', 'Gamma'),
    ];
    const result = deduplicateUnits(units);
    expect(result.uniqueCount).toBe(3);
    expect(result.totalUnits).toBe(3);
  });

  it('preserves correct unit indices across mixed duplicates', () => {
    const units = [
      makeUnit('1', 'A'),
      makeUnit('2', 'B'),
      makeUnit('3', 'A'),
      makeUnit('4', 'C'),
      makeUnit('5', 'B'),
    ];
    const result = deduplicateUnits(units);
    expect(result.uniqueCount).toBe(3);

    const groupA = result.uniqueSegments.find((s) => s.sourceText === 'A');
    expect(groupA?.unitIndices).toEqual([0, 2]);

    const groupB = result.uniqueSegments.find((s) => s.sourceText === 'B');
    expect(groupB?.unitIndices).toEqual([1, 4]);

    const groupC = result.uniqueSegments.find((s) => s.sourceText === 'C');
    expect(groupC?.unitIndices).toEqual([3]);
  });
});
