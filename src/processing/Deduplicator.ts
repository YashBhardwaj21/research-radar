import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { logger } from '../core/logger';
import { config } from '../core/config';
import levenshtein from 'fast-levenshtein';
import { PaperMetadata } from '../extractors/BaseExtractor';

const pool = new Pool({ connectionString: config.databaseUrl });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

export function normalizeIdentifier(type: string, rawValue: string): string {
  const upperType = type.trim().toUpperCase();
  const trimmed = rawValue.trim();

  if (upperType === 'DOI') {
    return trimmed
      .toLowerCase()
      .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
      .replace(/^doi:\s*/i, '');
  }
  if (upperType === 'ARXIV') {
    return trimmed.toLowerCase().replace(/^arxiv:\s*/i, '');
  }
  if (upperType === 'PMID') {
    return trimmed.replace(/^pmid:\s*/i, '').replace(/\D+/g, '');
  }
  if (upperType === 'OPENALEX') {
    return trimmed.replace(/^https?:\/\/openalex\.org\//i, '').toUpperCase();
  }
  return trimmed;
}

export class Deduplicator {
  static normalizeTitle(title: string): string {
    return title.toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  static async findDuplicateCandidate(paper: {
    title: string;
    doi?: string | null;
    year?: number | null;
    externalIds?: Record<string, string | undefined>;
  }): Promise<{ status: 'EXACT_MATCH' | 'UNCERTAIN_MATCH' | 'UNIQUE'; paperId?: string; similarity?: number }> {
    if (paper.doi) {
      const normDoi = normalizeIdentifier('DOI', paper.doi);
      const match = await prisma.paper.findFirst({
        where: {
          OR: [
            { doi: normDoi },
            { identifiers: { some: { type: 'DOI', value: normDoi } } },
          ],
        },
        select: { id: true },
      });
      if (match) return { status: 'EXACT_MATCH', paperId: match.id, similarity: 1.0 };
    }

    if (paper.externalIds) {
      for (const [type, val] of Object.entries(paper.externalIds)) {
        if (!val) continue;
        const normVal = normalizeIdentifier(type, val);
        if (!normVal) continue;
        const idMatch = await prisma.paperIdentifier.findFirst({
          where: { type: type.toUpperCase(), value: normVal },
          select: { paperId: true },
        });
        if (idMatch) return { status: 'EXACT_MATCH', paperId: idMatch.paperId, similarity: 1.0 };
      }
    }

    const normTitle = this.normalizeTitle(paper.title);
    if (normTitle && normTitle.length > 5) {
      const titleMatch = await prisma.paper.findFirst({
        where: { normalizedTitle: normTitle },
        select: { id: true },
      });
      if (titleMatch) return { status: 'EXACT_MATCH', paperId: titleMatch.id, similarity: 1.0 };
    }

    if (normTitle && normTitle.length > 5 && paper.year) {
      const candidates = await prisma.paper.findMany({
        where: { year: paper.year },
        select: { id: true, normalizedTitle: true },
        take: 300,
        orderBy: { createdAt: 'desc' },
      });

      for (const candidate of candidates) {
        if (!candidate.normalizedTitle) continue;
        const distance = levenshtein.get(normTitle, candidate.normalizedTitle);
        const maxLen = Math.max(normTitle.length, candidate.normalizedTitle.length);
        const similarity = 1 - distance / maxLen;

        if (similarity >= 0.95) {
          return { status: 'EXACT_MATCH', paperId: candidate.id, similarity };
        } else if (similarity >= 0.85) {
          return { status: 'UNCERTAIN_MATCH', paperId: candidate.id, similarity };
        }
      }
    }

    return { status: 'UNIQUE' };
  }

  /**
   * Resolves a Prisma P2002 unique-constraint conflict using the actual conflicting
   * field(s) in meta.target (doi, url, or PaperIdentifier) rather than assuming URL.
   */
  static async resolveP2002Conflict(
    err: any,
    metadata: { doi?: string | null; url?: string | null; externalIds?: Record<string, string | undefined> },
    db: any = prisma
  ): Promise<string | null> {
    if (err?.code !== 'P2002') return null;

    const target: string[] = Array.isArray(err.meta?.target)
      ? err.meta.target
      : err.meta?.target
      ? [String(err.meta.target)]
      : [];

    if ((target.includes('doi') || target.length === 0) && metadata.doi) {
      const normDoi = normalizeIdentifier('DOI', metadata.doi);
      const existing = await db.paper.findUnique({ where: { doi: normDoi }, select: { id: true } });
      if (existing) return existing.id;
    }

    if ((target.includes('url') || target.length === 0) && metadata.url) {
      const existing = await db.paper.findUnique({ where: { url: metadata.url }, select: { id: true } });
      if (existing) return existing.id;
    }

    if (metadata.externalIds) {
      for (const [type, val] of Object.entries(metadata.externalIds)) {
        if (!val) continue;
        const normVal = normalizeIdentifier(type, val);
        const existingId = await db.paperIdentifier.findUnique({
          where: { type_value: { type: type.toUpperCase(), value: normVal } },
          select: { paperId: true },
        });
        if (existingId) return existingId.paperId;
      }
    }

    return null;
  }

  static async processAndInsert(
    metadata: PaperMetadata & { externalIds?: Record<string, string | undefined> },
    sourceName: string,
    db: any = prisma
  ): Promise<{ paperId: string; isNew: boolean }> {
    const normDoi = metadata.doi ? normalizeIdentifier('DOI', metadata.doi) : null;

    if (normDoi) {
      const existingByDoi = await db.paper.findUnique({ where: { doi: normDoi }, select: { id: true } });
      if (existingByDoi) {
        return { paperId: existingByDoi.id, isNew: false };
      }
    }

    if (metadata.externalIds) {
      for (const [type, val] of Object.entries(metadata.externalIds)) {
        if (!val) continue;
        const normVal = normalizeIdentifier(type, val);
        const idMatch = await db.paperIdentifier.findUnique({
          where: { type_value: { type: type.toUpperCase(), value: normVal } },
          select: { paperId: true },
        });
        if (idMatch) {
          return { paperId: idMatch.paperId, isNew: false };
        }
      }
    }

    if (metadata.url) {
      const existingByUrl = await db.paper.findUnique({ where: { url: metadata.url }, select: { id: true } });
      if (existingByUrl) {
        return { paperId: existingByUrl.id, isNew: false };
      }
    }

    const normalizedTitle = this.normalizeTitle(metadata.title);
    if (normalizedTitle && normalizedTitle.length > 5) {
      const existingByTitle = await db.paper.findFirst({ where: { normalizedTitle }, select: { id: true } });
      if (existingByTitle) {
        return { paperId: existingByTitle.id, isNew: false };
      }
    }

    const actualSource = metadata.source || sourceName;
    const dbSource = await db.source.upsert({
      where: { name: actualSource },
      update: {},
      create: { name: actualSource },
    });

    if (normalizedTitle && normalizedTitle.length > 5 && dbSource) {
      const candidates = await db.paper.findMany({
        where: { year: metadata.year, sourceId: dbSource.id },
        select: { id: true, normalizedTitle: true },
        take: 500,
        orderBy: { createdAt: 'desc' },
      });

      for (const candidate of candidates) {
        if (!candidate.normalizedTitle) continue;
        const distance = levenshtein.get(normalizedTitle, candidate.normalizedTitle);
        const maxLen = Math.max(normalizedTitle.length, candidate.normalizedTitle.length);
        const similarity = 1 - distance / maxLen;

        if (similarity >= config.titleSimThreshold) {
          return { paperId: candidate.id, isNew: false };
        }
      }
    }

    const authorConnectOrCreate = (metadata.authors || [])
      .filter((a: string) => a && a.trim().length > 0)
      .map((authorName: string) => ({
        author: {
          connectOrCreate: {
            where: { name: authorName.trim() },
            create: { name: authorName.trim() },
          },
        },
      }));

    const identifierCreates: Array<{ type: string; value: string; source: string }> = [];
    if (normDoi) {
      identifierCreates.push({ type: 'DOI', value: normDoi, source: actualSource });
    }
    if (metadata.externalIds) {
      for (const [type, val] of Object.entries(metadata.externalIds)) {
        if (!val) continue;
        const normVal = normalizeIdentifier(type, val);
        if (normVal && !(type.toUpperCase() === 'DOI' && normVal === normDoi)) {
          identifierCreates.push({ type: type.toUpperCase(), value: normVal, source: actualSource });
        }
      }
    }

    try {
      const newPaper = await db.paper.create({
        data: {
          title: metadata.title,
          normalizedTitle,
          abstract: metadata.abstract,
          doi: normDoi,
          url: metadata.url,
          year: metadata.year,
          sourceId: dbSource.id,
          scrapedAt: new Date(),
          extractorVersion: metadata.extractorVersion || 'unknown',
          originatingQuery: metadata.originatingQuery || 'unknown',
          authors: {
            create: authorConnectOrCreate,
          },
          ...(identifierCreates.length > 0
            ? { identifiers: { create: identifierCreates } }
            : {}),
        },
      });
      return { paperId: newPaper.id, isNew: true };
    } catch (err: any) {
      const existingPaperId = await this.resolveP2002Conflict(
        err,
        { doi: normDoi, url: metadata.url, externalIds: metadata.externalIds },
        db
      );
      if (existingPaperId) {
        logger.warn({ existingPaperId, url: metadata.url }, 'Deduplicator: Resolved concurrent P2002 race');
        return { paperId: existingPaperId, isNew: false };
      }
      throw err;
    }
  }
}
