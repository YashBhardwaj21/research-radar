import { test, expect } from '@playwright/test';
import { CoordinateNormalizer } from '../../src/parsers/normalization/CoordinateNormalizer';
import { DocumentNormalizer } from '../../src/parsers/normalization/DocumentNormalizer';
import { normalizeCoordinates, denormalizeCoordinates } from '../../src/utils/coordinates';

test.describe('Priority 1 — Coordinate Provenance Normalisation', () => {
  test('Docling BOTTOMLEFT -> TOPLEFT uses t_new = H - t_old and b_new = H - b_old', () => {
    // Example from spec: H = 1000, l = 100, t = 800, r = 300, b = 600
    // Correct TOPLEFT: l = 100, t = 200, r = 300, b = 400
    const res = CoordinateNormalizer.normalize({
      bbox: { l: 100, t: 800, r: 300, b: 600 },
      coordOrigin: 'BOTTOMLEFT',
      units: 'pt',
      pageGeometry: {
        pageNumber: 1,
        width: 1000,
        height: 1000,
        units: 'pt',
        rotationDegrees: 0,
        inUnrotatedUserSpace: false,
      },
    });

    expect(res.valid).toBe(true);
    expect(res.normalizedBox).toEqual({
      left: 0.1,
      top: 0.2,
      right: 0.3,
      bottom: 0.4,
      width: 0.2,
      height: 0.2,
    });
    expect(res.coordinateSystem.origin).toBe('TOPLEFT');
    expect(res.raw.bbox).toEqual({ l: 100, t: 800, r: 300, b: 600 });
  });

  test('Handles TOPLEFT coordinates, CropBox offsets, and round-trip denormalization', () => {
    const res = CoordinateNormalizer.normalize({
      bbox: { l: 150, t: 250, r: 350, b: 450 },
      coordOrigin: 'TOPLEFT',
      units: 'pt',
      pageGeometry: {
        pageNumber: 2,
        width: 500,
        height: 800,
        units: 'pt',
        cropBoxOffset: { x: 50, y: 50 },
      },
    });

    expect(res.valid).toBe(true);
    expect(res.normalizedBox).toEqual({
      left: 0.2,
      top: 0.25,
      right: 0.6,
      bottom: 0.5,
      width: 0.4,
      height: 0.25,
    });

    const denorm = CoordinateNormalizer.denormalize(res.normalizedBox!, 500, 800);
    expect(denorm).toEqual({ x0: 100, y0: 200, x1: 300, y1: 400 });
  });

  test('Handles all 4 right-angle rotations only when inUnrotatedUserSpace=true and avoids double rotation', () => {
    const base = { l: 100, t: 800, r: 300, b: 600 }; // TOPLEFT after BOTTOMLEFT(H=1000): l=100, t=200, r=300, b=400

    for (const rot of [0, 90, 180, 270]) {
      const res = CoordinateNormalizer.normalize({
        bbox: base,
        coordOrigin: 'BOTTOMLEFT',
        units: 'pt',
        pageGeometry: {
          pageNumber: 1,
          width: 800,
          height: 1000,
          units: 'pt',
          rotationDegrees: rot,
          inUnrotatedUserSpace: true,
        },
      });
      expect(res.valid).toBe(true);
      expect(res.normalizedBox!.left).toBeGreaterThanOrEqual(0);
      expect(res.normalizedBox!.right).toBeLessThanOrEqual(1);
      expect(res.normalizedBox!.top).toBeGreaterThanOrEqual(0);
      expect(res.normalizedBox!.bottom).toBeLessThanOrEqual(1);
    }

    // When inUnrotatedUserSpace=false, rotation must NOT be applied again
    const noDoubleRot = CoordinateNormalizer.normalize({
      bbox: { l: 100, t: 200, r: 300, b: 400 },
      coordOrigin: 'TOPLEFT',
      units: 'pt',
      pageGeometry: {
        pageNumber: 1,
        width: 1000,
        height: 1000,
        units: 'pt',
        rotationDegrees: 90,
        inUnrotatedUserSpace: false,
      },
    });
    expect(noDoubleRot.normalizedBox).toEqual({
      left: 0.1,
      top: 0.2,
      right: 0.3,
      bottom: 0.4,
      width: 0.2,
      height: 0.2,
    });
  });

  test('Validation rejects non-finite, zero-sized, negative, out-of-bounds, and invalid page geometry without dropping text', () => {
    // Non-finite
    expect(
      CoordinateNormalizer.normalize({
        bbox: { l: Number.NaN, t: 10, r: 20, b: 30 },
        coordOrigin: 'TOPLEFT',
        units: 'pt',
        pageGeometry: { pageNumber: 1, width: 500, height: 500, units: 'pt' },
      }).valid
    ).toBe(false);

    // Zero width
    expect(
      CoordinateNormalizer.normalize({
        bbox: { l: 100, t: 100, r: 100, b: 200 },
        coordOrigin: 'TOPLEFT',
        units: 'pt',
        pageGeometry: { pageNumber: 1, width: 500, height: 500, units: 'pt' },
      }).valid
    ).toBe(false);

    // Slightly out of bounds -> clamped with warning
    const slight = CoordinateNormalizer.normalize({
      bbox: { l: -2, t: 10, r: 502, b: 100 },
      coordOrigin: 'TOPLEFT',
      units: 'pt',
      pageGeometry: { pageNumber: 1, width: 500, height: 500, units: 'pt' },
    });
    expect(slight.valid).toBe(true);
    expect(slight.normalizedBox?.left).toBe(0);
    expect(slight.normalizedBox?.right).toBe(1);
    expect(slight.warnings.length).toBeGreaterThan(0);

    // Significantly out of bounds -> invalid geometry
    expect(
      CoordinateNormalizer.normalize({
        bbox: { l: -100, t: 10, r: 200, b: 100 },
        coordOrigin: 'TOPLEFT',
        units: 'pt',
        pageGeometry: { pageNumber: 1, width: 500, height: 500, units: 'pt' },
      }).valid
    ).toBe(false);

    // DocumentNormalizer preserves table/text data even when geometry fails validation
    const doc = DocumentNormalizer.normalizeExtraction(
      {
        paperVersionId: 'v1',
        sections: [{ title: 'Intro', level: 1, content: 'Preserved text', orderIndex: 0 }],
        tables: [
          {
            id: 't1',
            label: 'Table 1',
            pageNumber: 1,
            headers: ['A'],
            rows: [['1']],
            rawCoordinates: { x0: 100, y0: 100, x1: 100, y1: 200 }, // zero width
          },
        ],
        figures: [],
        references: [],
        manifest: {
          parserName: 'docling',
          parserVersion: '2.0.0',
          readingOrderStatus: 'SUCCESS',
          sectionCoverageRatio: 1,
          tableCount: 1,
          tableExtractionStatus: 'EXACT',
          figureCount: 0,
          figureCaptionCoverage: 1,
          referenceCount: 0,
          referenceExtractionStatus: 'UNPARSED',
          warnings: [],
        },
      },
      { 1: { width: 595, height: 842 } }
    );
    expect(doc.sections[0].content).toBe('Preserved text');
    expect(doc.tables[0].normalizedBox).toBeUndefined();
    expect(doc.manifest.warnings.length).toBeGreaterThan(0);
  });

  test('Legacy coordinates.ts shim remains backward-compatible', () => {
    const norm = normalizeCoordinates({ x0: 50, y0: 100, x1: 250, y1: 300 }, 500, 1000);
    expect(norm).toEqual({ left: 0.1, top: 0.1, width: 0.4, height: 0.2 });
    expect(denormalizeCoordinates(norm, 500, 1000)).toEqual({ x0: 50, y0: 100, x1: 250, y1: 300 });
  });
});
