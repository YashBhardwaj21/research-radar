import { CanonicalExtractionOutput } from '../types';
import { CoordinateNormalizer } from './CoordinateNormalizer';

/**
 * DocumentNormalizer validates and normalizes extraction provenance into
 * canonical top-left page-relative coordinates without discarding valid text
 * or table data if geometry validation fails.
 */
export class DocumentNormalizer {
  public static normalizeExtraction(
    output: CanonicalExtractionOutput,
    pageGeometries?: Record<number, { width: number; height: number; rotationDegrees?: number }>
  ): CanonicalExtractionOutput {
    const warnings = [...(output.manifest.warnings || [])];

    const normalizeRawBox = (
      rawCoordinates: { x0: number; y0: number; x1: number; y1: number } | undefined,
      existingNormalized: { top: number; left: number; width: number; height: number } | undefined,
      pageNumber: number | undefined,
      label: string
    ) => {
      if (!rawCoordinates || !pageNumber) {
        return existingNormalized;
      }

      const geom = pageGeometries?.[pageNumber];
      if (!geom) {
        return existingNormalized;
      }

      // Raw coordinates from Docling sidecar are already in TOPLEFT (y0 = H - t_old, y1 = H - b_old)
      // or normalized if already provided; run CoordinateNormalizer once for validation & bounds.
      const res = CoordinateNormalizer.normalize({
        bbox: {
          l: rawCoordinates.x0,
          t: rawCoordinates.y0,
          r: rawCoordinates.x1,
          b: rawCoordinates.y1,
        },
        coordOrigin: 'TOPLEFT',
        units: 'pt',
        pageGeometry: {
          pageNumber,
          width: geom.width,
          height: geom.height,
          units: 'pt',
          rotationDegrees: geom.rotationDegrees || 0,
          inUnrotatedUserSpace: false,
        },
      });

      if (!res.valid || !res.normalizedBox) {
        warnings.push(...res.warnings.map((w) => `${label}: ${w}`));
        return undefined;
      }

      if (res.warnings.length > 0) {
        warnings.push(...res.warnings.map((w) => `${label}: ${w}`));
      }

      return {
        top: res.normalizedBox.top,
        left: res.normalizedBox.left,
        width: res.normalizedBox.width,
        height: res.normalizedBox.height,
      };
    };

    const tables = output.tables.map((t) => ({
      ...t,
      normalizedBox: normalizeRawBox(t.rawCoordinates, t.normalizedBox, t.pageNumber, t.label || t.id),
    }));

    const figures = output.figures.map((f) => ({
      ...f,
      normalizedBox: normalizeRawBox(f.rawCoordinates, f.normalizedBox, f.pageNumber, f.label || f.id),
    }));

    return {
      ...output,
      tables,
      figures,
      manifest: {
        ...output.manifest,
        warnings,
      },
    };
  }
}
