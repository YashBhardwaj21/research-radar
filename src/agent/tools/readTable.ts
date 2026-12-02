import { tool } from '@langchain/core/tools';
import { z } from 'zod';

export interface TableCell {
  text: string;
  rowSpan?: number;
  colSpan?: number;
  isHeader?: boolean;
}

export interface ReadTableInput {
  paperId: string;
  tableId: string;
  startRow?: number;
  maxRows?: number;
  startColumn?: number;
  maxColumns?: number;
}

export interface ReadTableResult {
  paperId: string;
  tableId: string;
  caption?: string;
  headers: TableCell[][];
  rows: TableCell[][];
  footnotes: string[];
  units?: string[];
  totalRows: number;
  nextStartRow?: number;
  truncated: boolean;
  provenance: {
    pageNumber?: number;
    elementId: string;
    xmlId?: string;
    sourceLocator?: string;
    extractionRunId?: string;
  };
}

export interface TrustedPaperAccessContext {
  userId: string;
  canAccessPaper?: (userId: string, paperId: string) => Promise<boolean>;
}

export const TABLE_LIMITS = {
  MAX_ROWS: 50,
  MAX_COLUMNS: 20,
  MAX_CELLS: 500,
  MAX_CELL_CHARS: 2000,
  MAX_RESPONSE_TOKENS: 6000,
} as const;

export class PaperAccessDeniedError extends Error {
  constructor(paperId: string) {
    super(`Access denied for paper "${paperId}"`);
    this.name = 'PaperAccessDeniedError';
  }
}

function toTableCell(raw: unknown, isHeader = false): TableCell {
  if (raw && typeof raw === 'object' && 'text' in (raw as any)) {
    const obj = raw as any;
    return {
      text: String(obj.text ?? '').slice(0, TABLE_LIMITS.MAX_CELL_CHARS),
      rowSpan: typeof obj.rowSpan === 'number' ? obj.rowSpan : undefined,
      colSpan: typeof obj.colSpan === 'number' ? obj.colSpan : undefined,
      isHeader: typeof obj.isHeader === 'boolean' ? obj.isHeader : isHeader,
    };
  }
  return {
    text: String(raw ?? '').slice(0, TABLE_LIMITS.MAX_CELL_CHARS),
    isHeader,
  };
}

function normalizeHeaderGrid(rawHeaders: unknown): TableCell[][] {
  if (!Array.isArray(rawHeaders) || rawHeaders.length === 0) return [];
  if (Array.isArray(rawHeaders[0])) {
    return (rawHeaders as unknown[][]).map((row) => row.map((c) => toTableCell(c, true)));
  }
  return [(rawHeaders as unknown[]).map((c) => toTableCell(c, true))];
}

function normalizeBodyGrid(rawRows: unknown): TableCell[][] {
  if (!Array.isArray(rawRows)) return [];
  return (rawRows as unknown[][]).map((row) =>
    Array.isArray(row) ? row.map((c) => toTableCell(c, false)) : [toTableCell(row, false)]
  );
}

/**
 * Bounded, read-only table reader enforcing:
 * 1. Trusted-context caller authorization (never model-supplied userId)
 * 2. Paper-to-element ownership verification
 * 3. Hard row, column, cell, character, and output token budgets
 */
export async function readPersistedTable(
  input: ReadTableInput,
  deps: {
    prisma: any;
    principal: TrustedPaperAccessContext;
    extractionRunId?: string;
  }
): Promise<ReadTableResult> {
  const { paperId, tableId } = input;
  if (!paperId || !tableId) {
    throw new Error('Both paperId and tableId are required.');
  }

  // 1. Caller authorization from trusted runtime context
  if (deps.principal.canAccessPaper) {
    const allowed = await deps.principal.canAccessPaper(deps.principal.userId, paperId);
    if (!allowed) {
      throw new PaperAccessDeniedError(paperId);
    }
  }

  // 2. Load persisted PaperElement with PaperVersion ownership
  const element = await deps.prisma.paperElement.findUnique({
    where: { id: tableId },
    include: {
      paperVersion: {
        select: { id: true, paperId: true },
      },
    },
  });

  if (!element || element.type !== 'TABLE') {
    throw new Error(`Persisted table element not found: "${tableId}"`);
  }

  if (element.paperVersion?.paperId !== paperId) {
    throw new Error(`Table "${tableId}" does not belong to paper "${paperId}"`);
  }

  const tableData = (element.tableDataJson as any) || {};
  const allHeaders = normalizeHeaderGrid(tableData.headers);
  const allRows = normalizeBodyGrid(tableData.rows);
  const totalRows = allRows.length;

  const startRow = Math.max(0, input.startRow || 0);
  const startCol = Math.max(0, input.startColumn || 0);
  const maxRows = Math.min(Math.max(1, input.maxRows || TABLE_LIMITS.MAX_ROWS), TABLE_LIMITS.MAX_ROWS);
  const maxCols = Math.min(Math.max(1, input.maxColumns || TABLE_LIMITS.MAX_COLUMNS), TABLE_LIMITS.MAX_COLUMNS);

  const slicedHeaders = allHeaders.map((hRow) => hRow.slice(startCol, startCol + maxCols));
  let candidateRows = allRows.slice(startRow, startRow + maxRows).map((r) => r.slice(startCol, startCol + maxCols));

  // Enforce MAX_CELLS and MAX_RESPONSE_TOKENS budgets
  let cellBudget = TABLE_LIMITS.MAX_CELLS;
  const boundedRows: TableCell[][] = [];
  let truncated = startRow + candidateRows.length < totalRows;

  const footnotes: string[] = Array.isArray(tableData.footnotes)
    ? tableData.footnotes.map(String)
    : tableData.footnotes
    ? [String(tableData.footnotes)]
    : [];

  for (const row of candidateRows) {
    if (cellBudget - row.length < 0) {
      truncated = true;
      break;
    }
    boundedRows.push(row);
    cellBudget -= row.length;

    const estTokens = Math.ceil(
      JSON.stringify({ headers: slicedHeaders, rows: boundedRows, footnotes }).length / 4
    );
    if (estTokens > TABLE_LIMITS.MAX_RESPONSE_TOKENS && boundedRows.length > 1) {
      boundedRows.pop();
      truncated = true;
      break;
    }
  }

  const nextStartRow = truncated ? startRow + boundedRows.length : undefined;

  return {
    paperId,
    tableId: element.id,
    caption: element.caption || undefined,
    headers: slicedHeaders,
    rows: boundedRows,
    footnotes,
    units: Array.isArray(tableData.units) ? tableData.units.map(String) : undefined,
    totalRows,
    nextStartRow,
    truncated,
    provenance: {
      pageNumber: element.pageNumber ?? undefined,
      elementId: element.id,
      xmlId: element.xmlId ?? undefined,
      sourceLocator: element.sourceLocator ?? undefined,
      extractionRunId: deps.extractionRunId,
    },
  };
}

export const ReadTableInputSchema = z.object({
  paperId: z.string().min(1).describe('Canonical paper ID owning the table.'),
  tableId: z.string().min(1).describe('Persisted PaperElement ID of the table.'),
  startRow: z.number().int().min(0).optional().describe('Zero-based starting row offset.'),
  maxRows: z.number().int().min(1).max(TABLE_LIMITS.MAX_ROWS).optional(),
  startColumn: z.number().int().min(0).optional(),
  maxColumns: z.number().int().min(1).max(TABLE_LIMITS.MAX_COLUMNS).optional(),
});

export function createReadTableTool(deps: {
  prisma: any;
  principal: TrustedPaperAccessContext;
}) {
  return tool(
    async (input: ReadTableInput) => {
      const result = await readPersistedTable(input, deps);
      return JSON.stringify(result);
    },
    {
      name: 'readTable',
      description:
        'Read a bounded, structured table with multi-level headers and provenance from a persisted paper.',
      schema: ReadTableInputSchema,
    }
  );
}
