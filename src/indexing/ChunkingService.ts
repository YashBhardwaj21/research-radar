import { CanonicalExtractionOutput, ExtractedSection, ExtractedTable, ExtractedFigure } from '../parsers/types';
import crypto from 'crypto';

export type ChunkModality = 'text' | 'table' | 'figure' | 'equation';

export interface StructureAwareChunk {
  chunkId: string;
  paperId: string;
  versionId: string;
  elementId?: string;
  modality: ChunkModality;
  sectionTitle: string;
  sectionLevel: number;
  headingPath: string[];
  content: string;
  pageNumber?: number;
  normalizedBox?: { top: number; left: number; width: number; height: number };
  tokenEstimate: number;
  chunkIndex: number;
  metadata?: Record<string, unknown>;
}

export interface ChunkingOptions {
  maxCharactersPerChunk?: number;
  overlapCharacters?: number;
  includeTables?: boolean;
  includeFigures?: boolean;
  assetId?: string;
  extractionRunId?: string;
}

export class ChunkingService {
  public static readonly CHUNKER_VERSION = '1.1.0';
  private readonly defaultMaxChars: number;
  private readonly defaultOverlap: number;

  constructor(options: ChunkingOptions = {}) {
    this.defaultMaxChars = options.maxCharactersPerChunk || 1500; // ~300-400 tokens
    this.defaultOverlap = options.overlapCharacters || 150;
  }

  public chunkExtraction(
    paperId: string,
    extraction: CanonicalExtractionOutput,
    options: ChunkingOptions = {}
  ): StructureAwareChunk[] {
    const maxChars = options.maxCharactersPerChunk || this.defaultMaxChars;
    const overlap = options.overlapCharacters || this.defaultOverlap;
    const includeTables = options.includeTables !== false;
    const includeFigures = options.includeFigures !== false;

    const chunks: StructureAwareChunk[] = [];
    let globalIndex = 0;

    // Track active heading hierarchy (level -> title)
    const activeHeadings: { level: number; title: string }[] = [];

    // 1. Text Sections
    for (const section of extraction.sections) {
      // Update heading stack
      while (activeHeadings.length > 0 && activeHeadings[activeHeadings.length - 1].level >= section.level) {
        activeHeadings.pop();
      }
      activeHeadings.push({ level: section.level, title: section.title });
      const currentHeadingPath = section.sectionPath?.length
        ? section.sectionPath
        : activeHeadings.map(h => h.title);

      const sectionChunks = this.chunkSectionText(
        paperId,
        extraction.paperVersionId,
        section,
        currentHeadingPath,
        globalIndex,
        maxChars,
        overlap,
        options
      );

      chunks.push(...sectionChunks);
      globalIndex += sectionChunks.length;
    }

    // 2. Modality: Tables
    if (includeTables && extraction.tables) {
      for (const table of extraction.tables) {
        const tableContent = this.serializeTableToMarkdown(table);
        const chunkId = this.generateDeterministicId(
          paperId,
          extraction.paperVersionId,
          'table',
          table.id,
          globalIndex
        );

        chunks.push({
          chunkId,
          paperId,
          versionId: extraction.paperVersionId,
          elementId: table.id,
          modality: 'table',
          sectionTitle: table.label || 'Table',
          sectionLevel: 2,
          headingPath: [table.label || 'Table'],
          content: tableContent,
          pageNumber: table.pageNumber,
          normalizedBox: table.normalizedBox,
          tokenEstimate: Math.ceil(tableContent.length / 4),
          chunkIndex: globalIndex++,
          metadata: {
            headers: table.headers,
            rowCount: table.rows.length,
            caption: table.caption,
            footnotes: table.footnotes,
          },
        });
      }
    }

    // 3. Modality: Figures
    if (includeFigures && extraction.figures) {
      for (const fig of extraction.figures) {
        const figContent = this.serializeFigureContent(fig);
        const chunkId = this.generateDeterministicId(
          paperId,
          extraction.paperVersionId,
          'figure',
          fig.id,
          globalIndex
        );

        chunks.push({
          chunkId,
          paperId,
          versionId: extraction.paperVersionId,
          elementId: fig.id,
          modality: 'figure',
          sectionTitle: fig.label || 'Figure',
          sectionLevel: 2,
          headingPath: [fig.label || 'Figure'],
          content: figContent,
          pageNumber: fig.pageNumber,
          normalizedBox: fig.normalizedBox,
          tokenEstimate: Math.ceil(figContent.length / 4),
          chunkIndex: globalIndex++,
          metadata: {
            label: fig.label,
            caption: fig.caption,
            storageKey: fig.storageKey,
          },
        });
      }
    }

    return chunks;
  }

  private chunkSectionText(
    paperId: string,
    versionId: string,
    section: ExtractedSection,
    headingPath: string[],
    startIndex: number,
    maxChars: number,
    overlap: number,
    options: ChunkingOptions = {}
  ): StructureAwareChunk[] {
    const rawText = section.content.trim();
    if (!rawText) return [];

    // Split by paragraphs first
    const paragraphs = rawText
      .split(/\n\s*\n/)
      .map(p => p.trim())
      .filter(p => p.length > 0);

    const result: StructureAwareChunk[] = [];
    let currentBuffer = '';
    let localChunkCount = 0;

    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];

      // If single paragraph exceeds maxChars, split by sentences
      if (p.length > maxChars) {
        if (currentBuffer.length > 0) {
          result.push(
            this.createChunk(
              paperId,
              versionId,
              section,
              headingPath,
              currentBuffer,
              startIndex + localChunkCount++,
              options
            )
          );
          currentBuffer = '';
        }

        const sentenceChunks = this.splitIntoSentences(p, maxChars, overlap);
        for (const sChunk of sentenceChunks) {
          result.push(
            this.createChunk(
              paperId,
              versionId,
              section,
              headingPath,
              sChunk,
              startIndex + localChunkCount++,
              options
            )
          );
        }
        continue;
      }

      // Check if adding this paragraph exceeds limit
      if (currentBuffer.length + p.length + 2 > maxChars && currentBuffer.length > 0) {
        result.push(
          this.createChunk(
            paperId,
            versionId,
            section,
            headingPath,
            currentBuffer,
            startIndex + localChunkCount++,
            options
          )
        );

        // Keep overlapping slice if enabled
        const overlapSlice = currentBuffer.slice(-overlap);
        currentBuffer = (overlapSlice ? overlapSlice + '\n\n' : '') + p;
      } else {
        currentBuffer = currentBuffer.length > 0 ? `${currentBuffer}\n\n${p}` : p;
      }
    }

    if (currentBuffer.trim().length > 0) {
      result.push(
        this.createChunk(
          paperId,
          versionId,
          section,
          headingPath,
          currentBuffer,
          startIndex + localChunkCount++,
          options
        )
      );
    }

    return result;
  }

  private splitIntoSentences(text: string, maxChars: number, overlap: number): string[] {
    const sentences = text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [text];
    const chunks: string[] = [];
    let buf = '';

    for (const s of sentences) {
      if (buf.length + s.length > maxChars && buf.length > 0) {
        chunks.push(buf.trim());
        const tail = buf.slice(-overlap);
        buf = tail + s;
      } else {
        buf += s;
      }
    }

    if (buf.trim().length > 0) {
      chunks.push(buf.trim());
    }

    return chunks;
  }

  private createChunk(
    paperId: string,
    versionId: string,
    section: ExtractedSection,
    headingPath: string[],
    content: string,
    index: number,
    options: ChunkingOptions = {}
  ): StructureAwareChunk {
    const trimmed = content.trim();
    const chunkId = this.generateDeterministicId(paperId, versionId, 'text', section.title, index);
    const contentHash = crypto.createHash('sha256').update(trimmed).digest('hex');
    return {
      chunkId,
      paperId,
      versionId,
      elementId: section.id,
      modality: 'text',
      sectionTitle: section.title,
      sectionLevel: section.level,
      headingPath,
      content: trimmed,
      pageNumber: section.pageNumber,
      tokenEstimate: Math.ceil(trimmed.length / 4),
      chunkIndex: index,
      metadata: {
        assetId: options.assetId,
        extractionRunId: options.extractionRunId,
        elementIds: section.id ? [section.id] : [],
        sectionPath: headingPath,
        pageStart: section.pageNumber,
        pageEnd: section.pageNumber,
        chunkerVersion: ChunkingService.CHUNKER_VERSION,
        contentHash,
        citationIds: section.citationIds,
      },
    };
  }

  private serializeTableToMarkdown(table: ExtractedTable): string {
    const parts: string[] = [];
    if (table.label || table.caption) {
      parts.push(`**${table.label || 'Table'}:** ${table.caption || ''}`.trim());
    }

    if (table.headers && table.headers.length > 0) {
      parts.push('| ' + table.headers.join(' | ') + ' |');
      parts.push('| ' + table.headers.map(() => '---').join(' | ') + ' |');
    }

    if (table.rows && table.rows.length > 0) {
      for (const row of table.rows) {
        parts.push('| ' + row.join(' | ') + ' |');
      }
    }

    if (table.footnotes) {
      parts.push(`*Notes:* ${table.footnotes}`);
    }

    return parts.join('\n');
  }

  private serializeFigureContent(figure: ExtractedFigure): string {
    const label = figure.label || 'Figure';
    const caption = figure.caption || '(No caption provided)';
    return `**${label}:** ${caption}`;
  }

  private generateDeterministicId(
    paperId: string,
    versionId: string,
    modality: string,
    descriptor: string,
    index: number
  ): string {
    const raw = `${paperId}:${versionId}:${modality}:${descriptor}:${index}`;
    const hash = crypto.createHash('sha256').update(raw).digest('hex').substring(0, 16);
    return `chk_${hash}`;
  }
}
