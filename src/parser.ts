import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type {
  XliffVersion,
  XliffDocument,
  TranslationUnit,
  SegmentContent,
  InlineElement,
  AppError,
} from './types.js';

export interface ParseResult {
  document: XliffDocument;
  version: XliffVersion;
  sourceLanguage: string;
}

const XLIFF_12_NS = 'urn:oasis:names:tc:xliff:document:1.2';
const XLIFF_20_NS = 'urn:oasis:names:tc:xliff:document:2.0';

const INLINE_TAGS = new Set(['bpt', 'ept', 'ph', 'x', 'g', 'mrk', 'it', 'sub']);

/**
 * Detect XLIFF version from XML content by inspecting namespace declarations.
 * Falls back to treating namespace-less <xliff> elements as 1.2-compatible.
 * Throws if the content is not valid XLIFF.
 */
export function detectVersion(xmlContent: string): XliffVersion {
  if (xmlContent.includes(XLIFF_12_NS)) {
    return '1.2';
  }
  if (xmlContent.includes(XLIFF_20_NS)) {
    return '2.0';
  }
  // Handle XLIFF files without namespace (e.g., version="1.0" or "1.1")
  // These use the same structure as 1.2, so treat them as 1.2-compatible
  const versionMatch = xmlContent.match(/<xliff[^>]*\bversion\s*=\s*["']([^"']*)["']/);
  if (versionMatch) {
    const ver = versionMatch[1];
    if (ver.startsWith('1.')) {
      return '1.2';
    }
  }
  throw new Error('No recognized XLIFF namespace found');
}

/**
 * Parse an XLIFF file and return a structured result or an AppError.
 */
export function parseXliff(xmlContent: string): ParseResult | AppError {
  // Validate XML first
  const validation = XMLValidator.validate(xmlContent);
  if (validation !== true) {
    return {
      kind: 'invalid_xml',
      message: validation.err.msg,
      line: validation.err.line,
      column: validation.err.col,
    };
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    preserveOrder: true,
    commentPropName: '__comment',
    cdataPropName: '__cdata',
    trimValues: false,
    parseTagValue: false,
    processEntities: true,
    stopNodes: ['*.source', '*.target'],
  });

  let rawTree: Record<string, unknown>[];
  try {
    rawTree = parser.parse(xmlContent);
  } catch {
    return {
      kind: 'invalid_xml',
      message: 'Failed to parse XML content',
    };
  }

  // Extract XML declaration if present
  const xmlDeclaration = extractXmlDeclaration(xmlContent);

  // Find the xliff root element
  const xliffEntry = findElement(rawTree, 'xliff');
  if (!xliffEntry) {
    // Check what root element we have
    const detectedRoot = detectRootElement(rawTree);
    return {
      kind: 'unsupported_xliff',
      detectedRoot: detectedRoot || 'unknown',
    };
  }

  // Detect version
  let version: XliffVersion;
  try {
    version = detectVersion(xmlContent);
  } catch {
    const detectedRoot = detectRootElement(rawTree);
    return {
      kind: 'unsupported_xliff',
      detectedRoot: detectedRoot || 'xliff',
    };
  }

  // Extract source language and translation units based on version
  if (version === '1.2') {
    return parseXliff12(rawTree, xliffEntry, version, xmlDeclaration);
  } else {
    return parseXliff20(rawTree, xliffEntry, version, xmlDeclaration);
  }
}

function extractXmlDeclaration(xmlContent: string): string | undefined {
  const match = xmlContent.match(/<\?xml[^?]*\?>/);
  return match ? match[0] : undefined;
}

function detectRootElement(tree: Record<string, unknown>[]): string {
  for (const node of tree) {
    for (const key of Object.keys(node)) {
      if (key !== ':@' && !key.startsWith('?') && !key.startsWith('__')) {
        return key;
      }
    }
  }
  return 'unknown';
}

/**
 * Find an element by tag name in a preserveOrder tree.
 * In preserveOrder mode, each node is { tagName: children[], ':@': attrs }.
 */
function findElement(
  nodes: Record<string, unknown>[],
  tagName: string
): { node: Record<string, unknown>; index: number } | undefined {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (tagName in node) {
      return { node, index: i };
    }
  }
  return undefined;
}

function getAttrs(node: Record<string, unknown>): Record<string, string> {
  const colonAt = node[':@'] as Record<string, string> | undefined;
  return colonAt ?? {};
}

function getChildren(node: Record<string, unknown>, tagName: string): Record<string, unknown>[] {
  const children = node[tagName];
  if (Array.isArray(children)) {
    return children as Record<string, unknown>[];
  }
  return [];
}

// ─── XLIFF 1.2 Parsing ───

function parseXliff12(
  rawTree: Record<string, unknown>[],
  xliffEntry: { node: Record<string, unknown>; index: number },
  version: XliffVersion,
  xmlDeclaration: string | undefined
): ParseResult | AppError {
  const xliffChildren = getChildren(xliffEntry.node, 'xliff');
  const xliffAttrs = getAttrs(xliffEntry.node);

  // Find <file> element(s) — XLIFF 1.2 has <file> children
  let sourceLanguage = '';
  let targetLanguage: string | undefined;
  const translationUnits: TranslationUnit[] = [];

  for (let fileIdx = 0; fileIdx < xliffChildren.length; fileIdx++) {
    const fileNode = xliffChildren[fileIdx];
    if (!('file' in fileNode)) continue;

    const fileAttrs = getAttrs(fileNode);
    if (!sourceLanguage && fileAttrs['@_source-language']) {
      sourceLanguage = fileAttrs['@_source-language'];
    }
    if (!targetLanguage && fileAttrs['@_target-language']) {
      targetLanguage = fileAttrs['@_target-language'];
    }

    const fileChildren = getChildren(fileNode, 'file');

    // Find <body> inside <file>
    for (let bodyIdx = 0; bodyIdx < fileChildren.length; bodyIdx++) {
      const bodyNode = fileChildren[bodyIdx];
      if (!('body' in bodyNode)) continue;

      const bodyChildren = getChildren(bodyNode, 'body');

      // Collect <trans-unit> elements, possibly nested in <group>
      collectTransUnits12(
        bodyChildren,
        translationUnits,
        [xliffEntry.index, 'xliff', fileIdx, 'file', bodyIdx, 'body']
      );
    }
  }

  if (!sourceLanguage) {
    sourceLanguage = xliffAttrs['@_source-language'] || '';
  }

  return {
    document: {
      version,
      rawXmlDeclaration: xmlDeclaration,
      sourceLanguage,
      targetLanguage,
      translationUnits,
      rawTree: rawTree as unknown as Record<string, unknown>,
    },
    version,
    sourceLanguage,
  };
}

function collectTransUnits12(
  nodes: Record<string, unknown>[],
  units: TranslationUnit[],
  basePath: (string | number)[]
): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];

    if ('trans-unit' in node) {
      const attrs = getAttrs(node);
      const tuChildren = getChildren(node, 'trans-unit');
      const id = attrs['@_id'] || '';

      // Extract clean attributes (without @_ prefix)
      const cleanAttrs: Record<string, string> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key.startsWith('@_')) {
          cleanAttrs[key.slice(2)] = value;
        }
      }

      let source: SegmentContent | undefined;
      let target: SegmentContent | undefined;

      for (const child of tuChildren) {
        if ('source' in child) {
          source = parseSegmentContent12(child, 'source');
        } else if ('target' in child) {
          target = parseSegmentContent12(child, 'target');
        }
      }

      if (source) {
        units.push({
          id,
          source,
          target,
          attributes: cleanAttrs,
          treePath: [...basePath, i, 'trans-unit'],
        });
      }
    } else if ('group' in node) {
      // Recurse into groups
      const groupChildren = getChildren(node, 'group');
      collectTransUnits12(groupChildren, units, [...basePath, i, 'group']);
    }
  }
}

function parseSegmentContent12(
  node: Record<string, unknown>,
  tagName: string
): SegmentContent {
  // With stopNodes, the content is preserved as raw text
  const children = node[tagName];
  let rawContent = '';

  if (Array.isArray(children)) {
    for (const child of children as Record<string, unknown>[]) {
      if ('#text' in child) {
        rawContent += String(child['#text']);
      }
    }
  } else if (typeof children === 'string') {
    rawContent = children;
  }

  // If the raw content is empty, check if there's a text value directly
  if (!rawContent && children !== undefined && !Array.isArray(children)) {
    rawContent = String(children);
  }

  const inlineElements = extractInlineElements(rawContent);
  const plainText = stripInlineElements(rawContent);

  return {
    plainText,
    rawContent,
    inlineElements,
  };
}

// ─── XLIFF 2.0/2.1 Parsing ───

function parseXliff20(
  rawTree: Record<string, unknown>[],
  xliffEntry: { node: Record<string, unknown>; index: number },
  version: XliffVersion,
  xmlDeclaration: string | undefined
): ParseResult | AppError {
  const xliffChildren = getChildren(xliffEntry.node, 'xliff');
  const xliffAttrs = getAttrs(xliffEntry.node);

  const sourceLanguage = xliffAttrs['@_srcLang'] || xliffAttrs['@_source-language'] || '';
  const targetLanguage = xliffAttrs['@_trgLang'] || xliffAttrs['@_target-language'] || undefined;

  const translationUnits: TranslationUnit[] = [];

  // XLIFF 2.0 has <file> children directly under <xliff>
  for (let fileIdx = 0; fileIdx < xliffChildren.length; fileIdx++) {
    const fileNode = xliffChildren[fileIdx];
    if (!('file' in fileNode)) continue;

    const fileChildren = getChildren(fileNode, 'file');

    // Collect <unit> elements (possibly nested in <group>)
    collectUnits20(
      fileChildren,
      translationUnits,
      [xliffEntry.index, 'xliff', fileIdx, 'file']
    );
  }

  return {
    document: {
      version,
      rawXmlDeclaration: xmlDeclaration,
      sourceLanguage,
      targetLanguage,
      translationUnits,
      rawTree: rawTree as unknown as Record<string, unknown>,
    },
    version,
    sourceLanguage,
  };
}

function collectUnits20(
  nodes: Record<string, unknown>[],
  units: TranslationUnit[],
  basePath: (string | number)[]
): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];

    if ('unit' in node) {
      const attrs = getAttrs(node);
      const unitChildren = getChildren(node, 'unit');
      const id = attrs['@_id'] || '';

      const cleanAttrs: Record<string, string> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key.startsWith('@_')) {
          cleanAttrs[key.slice(2)] = value;
        }
      }

      // Find <segment> inside <unit>
      for (let segIdx = 0; segIdx < unitChildren.length; segIdx++) {
        const segNode = unitChildren[segIdx];
        if (!('segment' in segNode)) continue;

        const segChildren = getChildren(segNode, 'segment');
        let source: SegmentContent | undefined;
        let target: SegmentContent | undefined;

        for (const child of segChildren) {
          if ('source' in child) {
            source = parseSegmentContent20(child, 'source');
          } else if ('target' in child) {
            target = parseSegmentContent20(child, 'target');
          }
        }

        if (source) {
          units.push({
            id,
            source,
            target,
            attributes: cleanAttrs,
            treePath: [...basePath, i, 'unit', segIdx, 'segment'],
          });
        }
      }
    } else if ('group' in node) {
      const groupChildren = getChildren(node, 'group');
      collectUnits20(groupChildren, units, [...basePath, i, 'group']);
    }
  }
}

function parseSegmentContent20(
  node: Record<string, unknown>,
  tagName: string
): SegmentContent {
  // Same approach as 1.2 since we use stopNodes
  return parseSegmentContent12(node, tagName);
}

// ─── Inline Element Extraction ───

/**
 * Extract inline XLIFF elements from raw XML content.
 * Handles: bpt, ept, ph, x, g, mrk, it, sub
 */
function extractInlineElements(rawContent: string): InlineElement[] {
  const elements: InlineElement[] = [];

  // Match self-closing tags like <x id="1"/> and opening/closing tags like <bpt id="1">...</bpt>
  // Also match tags without attributes
  const tagRegex = /<(bpt|ept|ph|x|g|mrk|it|sub)(\s[^>]*)?\/?>/gi;
  let match: RegExpExecArray | null;

  const seen = new Set<string>();

  while ((match = tagRegex.exec(rawContent)) !== null) {
    const tag = match[1].toLowerCase();
    if (!INLINE_TAGS.has(tag)) continue;

    let rawXml: string;

    // Check if self-closing
    if (match[0].endsWith('/>')) {
      rawXml = match[0];
    } else {
      // Find the closing tag for paired elements
      const closingTag = `</${tag}>`;
      const closingIdx = rawContent.indexOf(closingTag, match.index);
      if (closingIdx !== -1) {
        rawXml = rawContent.slice(match.index, closingIdx + closingTag.length);
      } else {
        rawXml = match[0];
      }
    }

    // Avoid duplicates for the same raw XML
    if (seen.has(rawXml)) continue;
    seen.add(rawXml);

    // Extract id attribute if present
    const idMatch = rawXml.match(/\bid=["']([^"']*)["']/);
    const id = idMatch ? idMatch[1] : undefined;

    elements.push({ tag, id, rawXml });
  }

  return elements;
}

/**
 * Strip inline XLIFF elements from content to produce plain text.
 */
function stripInlineElements(rawContent: string): string {
  // Remove self-closing inline tags
  let text = rawContent.replace(/<(bpt|ept|ph|x|g|mrk|it|sub)(\s[^>]*)?\s*\/>/gi, '');

  // Remove paired inline tags and their wrappers (keep inner text for g, mrk)
  for (const tag of ['bpt', 'ept', 'ph', 'it', 'sub']) {
    const regex = new RegExp(`<${tag}(\\s[^>]*)?>.*?</${tag}>`, 'gis');
    text = text.replace(regex, '');
  }

  // For g and mrk, keep inner content but remove the tags
  for (const tag of ['g', 'mrk']) {
    const openRegex = new RegExp(`<${tag}(\\s[^>]*)?>`, 'gi');
    const closeRegex = new RegExp(`</${tag}>`, 'gi');
    text = text.replace(openRegex, '');
    text = text.replace(closeRegex, '');
  }

  return text;
}
