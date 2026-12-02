import { SaxesParser, SaxesTagNS } from 'saxes';

export class XmlSecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XmlSecurityError';
  }
}

export class XmlMalformedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XmlMalformedError';
  }
}

export interface XmlNode {
  name: string;
  local: string;
  uri: string;
  attributes: Record<string, string>;
  children: XmlNode[];
  text: string;
  line: number;
}

export interface XmlParseLimits {
  maxBytes?: number;
  maxDepth?: number;
  maxElements?: number;
  maxTextBytes?: number;
}

const DEFAULT_LIMITS: Required<XmlParseLimits> = {
  maxBytes: 20 * 1024 * 1024, // 20 MB
  maxDepth: 128,
  maxElements: 250_000,
  maxTextBytes: 15 * 1024 * 1024,
};

/**
 * Strict, namespace-aware XML parser built on saxes.
 * Enforces OWASP XXE & entity-expansion defenses:
 * - Rejects DOCTYPE and ENTITY declarations
 * - No external network/entity resolution
 * - Bounded input bytes, nesting depth, element count, and text size
 * - Fails closed on any malformed XML
 */
export function parseXmlStrict(xmlContent: string, limits: XmlParseLimits = {}): XmlNode {
  const cfg = { ...DEFAULT_LIMITS, ...limits };

  if (!xmlContent || !xmlContent.trim()) {
    throw new XmlMalformedError('XML input is empty.');
  }

  const byteLen = Buffer.byteLength(xmlContent, 'utf8');
  if (byteLen > cfg.maxBytes) {
    throw new XmlSecurityError(`XML size (${byteLen} bytes) exceeds maximum limit (${cfg.maxBytes} bytes).`);
  }

  // Reject DOCTYPE / ENTITY declarations upfront before streaming
  if (/<!(?:DOCTYPE|ENTITY|ELEMENT|ATTLIST)\b/i.test(xmlContent)) {
    throw new XmlSecurityError('DOCTYPE and DTD/ENTITY declarations are forbidden.');
  }

  const parser = new SaxesParser({ xmlns: true, position: true });
  const stack: XmlNode[] = [];
  let root: XmlNode | null = null;
  let elementCount = 0;
  let totalTextBytes = 0;
  let fatalError: Error | null = null;

  parser.on('doctype', () => {
    fatalError = new XmlSecurityError('DOCTYPE declarations are forbidden.');
  });

  parser.on('error', (err) => {
    if (!fatalError) {
      fatalError = new XmlMalformedError(`Malformed XML: ${err.message}`);
    }
  });

  parser.on('opentag', (tag: SaxesTagNS) => {
    if (fatalError) return;

    elementCount++;
    if (elementCount > cfg.maxElements) {
      fatalError = new XmlSecurityError(`XML element count exceeds maximum limit (${cfg.maxElements}).`);
      return;
    }

    if (stack.length + 1 > cfg.maxDepth) {
      fatalError = new XmlSecurityError(`XML nesting depth exceeds maximum limit (${cfg.maxDepth}).`);
      return;
    }

    const attrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(tag.attributes)) {
      attrs[k] = typeof v === 'string' ? v : v.value;
    }

    const node: XmlNode = {
      name: tag.name,
      local: tag.local,
      uri: tag.uri,
      attributes: attrs,
      children: [],
      text: '',
      line: parser.line,
    };

    if (stack.length > 0) {
      stack[stack.length - 1].children.push(node);
    } else {
      root = node;
    }
    stack.push(node);
  });

  parser.on('text', (text: string) => {
    if (fatalError || stack.length === 0) return;
    totalTextBytes += Buffer.byteLength(text, 'utf8');
    if (totalTextBytes > cfg.maxTextBytes) {
      fatalError = new XmlSecurityError(`XML text size exceeds maximum limit (${cfg.maxTextBytes} bytes).`);
      return;
    }
    stack[stack.length - 1].text += text;
  });

  parser.on('cdata', (cdata: string) => {
    if (fatalError || stack.length === 0) return;
    totalTextBytes += Buffer.byteLength(cdata, 'utf8');
    if (totalTextBytes > cfg.maxTextBytes) {
      fatalError = new XmlSecurityError(`XML text size exceeds maximum limit (${cfg.maxTextBytes} bytes).`);
      return;
    }
    stack[stack.length - 1].text += cdata;
  });

  parser.on('closetag', () => {
    if (fatalError) return;
    stack.pop();
  });

  parser.write(xmlContent).close();

  if (fatalError) {
    throw fatalError;
  }

  if (!root || stack.length !== 0) {
    throw new XmlMalformedError('Malformed XML: unclosed root or elements.');
  }

  return root;
}

export function getNodeText(node: XmlNode): string {
  const parts: string[] = [];
  const walk = (n: XmlNode) => {
    if (n.text) parts.push(n.text);
    for (const child of n.children) {
      walk(child);
    }
  };
  walk(node);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export function findChild(node: XmlNode, localName: string): XmlNode | undefined {
  return node.children.find((c) => c.local === localName);
}

export function findChildren(node: XmlNode, localName: string): XmlNode[] {
  return node.children.filter((c) => c.local === localName);
}

export function findDescendants(node: XmlNode, localName: string): XmlNode[] {
  const out: XmlNode[] = [];
  const walk = (n: XmlNode) => {
    for (const c of n.children) {
      if (c.local === localName) out.push(c);
      walk(c);
    }
  };
  walk(node);
  return out;
}
