import type { TranslationUnit, DeduplicationResult, UniqueSegment, InlineElement } from './types.js';

/**
 * Computes a fingerprint of a translation unit's inline elements.
 * Captures tag names, ids, and order so that units with the same plainText
 * but different inline structures are placed in separate groups.
 */
export function computeInlineFingerprint(unit: TranslationUnit): string {
  const elements = unit.source.inlineElements;
  if (elements.length === 0) {
    return '';
  }

  return elements
    .map((el: InlineElement) => {
      const parts = [el.tag];
      if (el.id !== undefined) {
        parts.push(el.id);
      }
      return parts.join(':');
    })
    .join('|');
}

/**
 * Groups translation units by identical source plainText + inline element fingerprint.
 * Units with the same text but different inline structures are kept in separate groups.
 */
export function deduplicateUnits(units: TranslationUnit[]): DeduplicationResult {
  const groupMap = new Map<string, UniqueSegment>();

  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    const fingerprint = computeInlineFingerprint(unit);
    const key = `${unit.source.plainText}\0${fingerprint}`;

    const existing = groupMap.get(key);
    if (existing) {
      existing.unitIndices.push(i);
    } else {
      groupMap.set(key, {
        sourceText: unit.source.plainText,
        inlineFingerprint: fingerprint,
        unitIndices: [i],
      });
    }
  }

  const uniqueSegments = Array.from(groupMap.values());

  return {
    uniqueSegments,
    totalUnits: units.length,
    uniqueCount: uniqueSegments.length,
  };
}
