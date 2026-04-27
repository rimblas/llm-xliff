import { XMLBuilder } from 'fast-xml-parser';
import type { XliffDocument } from './types.js';

/**
 * Serialize an XliffDocument back to valid XLIFF XML.
 *
 * Uses the rawTree (parsed with preserveOrder: true) for serialization fidelity,
 * updating target-language attributes and target segment content before building.
 */
export function printXliff(document: XliffDocument): string {
  const tree = deepClone(document.rawTree) as unknown as Record<string, unknown>[];

  // Set target-language attribute on the appropriate element
  if (document.targetLanguage) {
    setTargetLanguageAttribute(tree, document.version, document.targetLanguage);
  }

  // Update target segments in the rawTree from translationUnits
  for (const unit of document.translationUnits) {
    if (unit.target) {
      applyTargetToTree(tree, unit.treePath, unit.target.rawContent, document.version);
    }
  }

  const builder = new XMLBuilder({
    ignoreAttributes: false,
    preserveOrder: true,
    commentPropName: '__comment',
    cdataPropName: '__cdata',
    format: true,
    indentBy: '  ',
    suppressEmptyNode: false,
    stopNodes: ['*.source', '*.target'],
  });

  let xml: string = builder.build(tree);

  // The XMLBuilder with format:true + preserved whitespace from stopNodes/trimValues:false
  // produces extra blank lines. Remove all blank lines (lines containing only whitespace).
  xml = xml
    .split('\n')
    .filter((line, i, arr) => {
      // Remove lines that are empty/whitespace-only AND followed by another line
      // Keep the line if it has non-whitespace content
      if (line.trim() !== '') return true;
      // Keep a blank line only if the next line also has content (preserve intentional spacing)
      // Actually, just remove all blank lines for clean output
      return false;
    })
    .join('\n');

  // Prepend XML declaration if the original had one
  if (document.rawXmlDeclaration) {
    // The builder may produce a <?xml ...?> PI node; if so, avoid duplication
    if (!xml.trimStart().startsWith('<?xml')) {
      xml = document.rawXmlDeclaration + '\n' + xml;
    }
  }

  // Ensure file ends with a newline
  if (!xml.endsWith('\n')) {
    xml += '\n';
  }

  return xml;
}

/**
 * Deep-clone a value (handles arrays, plain objects, and primitives).
 */
function deepClone<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(item => deepClone(item)) as unknown as T;
  }
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    result[key] = deepClone((value as Record<string, unknown>)[key]);
  }
  return result as T;
}


/**
 * Set the target-language attribute on the correct element based on XLIFF version.
 * - XLIFF 1.2: target-language on each <file> element
 * - XLIFF 2.0: trgLang on the <xliff> element
 */
function setTargetLanguageAttribute(
  tree: Record<string, unknown>[],
  version: string,
  targetLanguage: string
): void {
  if (version === '1.2') {
    // Find <xliff> → <file> elements and set target-language
    const xliffNode = findNodeByTag(tree, 'xliff');
    if (!xliffNode) return;

    const xliffChildren = xliffNode['xliff'] as Record<string, unknown>[];
    if (!Array.isArray(xliffChildren)) return;

    for (const child of xliffChildren) {
      if ('file' in child) {
        ensureAttrs(child);
        const attrs = child[':@'] as Record<string, string>;
        attrs['@_target-language'] = targetLanguage;
      }
    }
  } else {
    // XLIFF 2.0: set trgLang on <xliff>
    const xliffNode = findNodeByTag(tree, 'xliff');
    if (!xliffNode) return;

    ensureAttrs(xliffNode);
    const attrs = xliffNode[':@'] as Record<string, string>;
    attrs['@_trgLang'] = targetLanguage;
  }
}

/**
 * Find the first node with a given tag name in a preserveOrder array.
 */
function findNodeByTag(
  nodes: Record<string, unknown>[],
  tagName: string
): Record<string, unknown> | undefined {
  for (const node of nodes) {
    if (tagName in node) {
      return node;
    }
  }
  return undefined;
}

/**
 * Ensure a node has a ':@' attributes object.
 */
function ensureAttrs(node: Record<string, unknown>): void {
  if (!node[':@']) {
    node[':@'] = {};
  }
}

/**
 * Apply a translated target's rawContent into the rawTree at the location
 * indicated by treePath.
 *
 * treePath for XLIFF 1.2 ends with 'trans-unit' — the children of that node
 * contain <source> and <target> elements.
 *
 * treePath for XLIFF 2.0 ends with 'segment' — the children of that node
 * contain <source> and <target> elements.
 */
function applyTargetToTree(
  tree: Record<string, unknown>[],
  treePath: (string | number)[],
  rawContent: string,
  version: string
): void {
  // Navigate to the parent node using treePath
  let current: unknown = tree;

  for (const step of treePath) {
    if (current === undefined || current === null) return;

    if (typeof step === 'number') {
      if (Array.isArray(current)) {
        current = current[step];
      } else {
        return;
      }
    } else {
      // string key — access property on object
      current = (current as Record<string, unknown>)[step];
    }
  }

  // current should now be the children array of the trans-unit or segment
  if (!Array.isArray(current)) return;

  const children = current as Record<string, unknown>[];

  // Find existing <target> or insert one after <source>
  let targetIdx = -1;
  let sourceIdx = -1;

  for (let i = 0; i < children.length; i++) {
    if ('target' in children[i]) {
      targetIdx = i;
    }
    if ('source' in children[i]) {
      sourceIdx = i;
    }
  }

  // Build the target node in preserveOrder format.
  // With stopNodes, the content is stored as a text child.
  const targetNode: Record<string, unknown> = {
    target: [{ '#text': rawContent }],
  };

  if (targetIdx >= 0) {
    // Preserve any existing attributes on the target element
    const existingAttrs = children[targetIdx][':@'];
    if (existingAttrs) {
      targetNode[':@'] = existingAttrs;
    }
    children[targetIdx] = targetNode;
  } else if (sourceIdx >= 0) {
    // Insert target right after source
    children.splice(sourceIdx + 1, 0, targetNode);
  } else {
    // Fallback: append
    children.push(targetNode);
  }
}
