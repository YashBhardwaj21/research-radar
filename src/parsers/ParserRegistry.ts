import { SaxesParser } from 'saxes';
import { CanonicalExtractionOutput, DetectedDocumentFormat } from './types';
import { DocumentInput, DocumentParser } from './DocumentParser';
import { NativeJatsParser } from './NativeJatsParser';
import { NativeTeiParser } from './NativeTeiParser';
import { doclingClient } from './DoclingClient';

export class UnsupportedDocumentFormatError extends Error {
  public readonly format: DetectedDocumentFormat;

  constructor(format: DetectedDocumentFormat, message?: string) {
    super(message || `Unsupported document format: "${format}"`);
    this.name = 'UnsupportedDocumentFormatError';
    this.format = format;
  }
}

/**
 * Inspects actual content signatures (magic bytes + XML root element/namespace)
 * rather than trusting supplied Content-Type or filename extensions.
 */
export function detectDocumentFormat(buffer: Buffer): DetectedDocumentFormat {
  if (!buffer || buffer.length === 0) {
    return 'unsupported';
  }

  // 1. Check PDF magic signature (%PDF-)
  const head = buffer.subarray(0, Math.min(buffer.length, 2048)).toString('utf8').trimStart();
  if (head.startsWith('%PDF-')) {
    return 'pdf';
  }

  // 2. Check HTML signature (keep separate from XML/JATS)
  const headLower = head.toLowerCase();
  if (headLower.startsWith('<!doctype html') || headLower.startsWith('<html')) {
    return 'html';
  }

  // 3. Check XML root element and namespace using saxes
  if (head.startsWith('<')) {
    // Reject DOCTYPE / ENTITY upfront
    if (/<!(?:DOCTYPE|ENTITY)\b/i.test(head)) {
      return 'unsupported';
    }

    let rootLocal = '';
    let rootUri = '';
    let parseFailed = false;

    try {
      const parser = new SaxesParser({ xmlns: true });
      parser.on('error', () => {
        parseFailed = true;
      });
      parser.on('opentag', (tag) => {
        if (!rootLocal) {
          rootLocal = tag.local;
          rootUri = tag.uri || '';
        }
      });
      // Feed only enough prefix to inspect the root element
      const sample = buffer.subarray(0, Math.min(buffer.length, 8192)).toString('utf8');
      parser.write(sample);
    } catch {
      parseFailed = true;
    }

    if (parseFailed && !rootLocal) {
      return 'unsupported';
    }

    if (rootLocal === 'TEI' || rootLocal === 'teiCorpus' || rootUri.includes('tei-c.org')) {
      return 'tei';
    }

    if (
      rootLocal === 'article' ||
      rootLocal === 'pmc-articleset' ||
      rootUri.includes('jats.nlm.nih.gov')
    ) {
      return 'jats';
    }

    if (rootLocal.toLowerCase() === 'html') {
      return 'html';
    }
  }

  return 'unsupported';
}

export class ParserRegistry {
  private readonly parsers: DocumentParser[] = [];

  constructor(parsers?: DocumentParser[]) {
    if (parsers) {
      this.parsers = [...parsers];
    } else {
      this.register(doclingClient);
      this.register(new NativeJatsParser());
      this.register(new NativeTeiParser());
    }
  }

  public register(parser: DocumentParser): void {
    this.parsers.push(parser);
  }

  public getParser(format: DetectedDocumentFormat): DocumentParser | undefined {
    return this.parsers.find((p) => p.supports(format));
  }

  public async parseDocument(input: DocumentInput): Promise<{
    format: DetectedDocumentFormat;
    parser: DocumentParser;
    output: CanonicalExtractionOutput;
  }> {
    const format = detectDocumentFormat(input.buffer);
    const parser = this.getParser(format);

    if (!parser) {
      throw new UnsupportedDocumentFormatError(format);
    }

    const output = await parser.parse(input);
    return { format, parser, output };
  }
}

export const parserRegistry = new ParserRegistry();
