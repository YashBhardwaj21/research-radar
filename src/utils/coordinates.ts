import { CoordinateNormalizer } from '../parsers/normalization/CoordinateNormalizer';

/**
 * Temporary re-export shim for backward compatibility.
 * Actual implementation lives in src/parsers/normalization/CoordinateNormalizer.ts.
 */
export interface NormalizedBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface RawBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function normalizeCoordinates(raw: RawBox, pageWidth: number, pageHeight: number): NormalizedBox {
  const res = CoordinateNormalizer.normalize({
    bbox: { l: raw.x0, t: raw.y0, r: raw.x1, b: raw.y1 },
    coordOrigin: 'TOPLEFT',
    units: 'px',
    pageGeometry: {
      pageNumber: 1,
      width: pageWidth,
      height: pageHeight,
      units: 'px',
      rotationDegrees: 0,
      inUnrotatedUserSpace: false,
    },
  });

  if (!res.valid || !res.normalizedBox) {
    throw new Error(res.warnings[0] || `Invalid page dimensions: ${pageWidth}x${pageHeight}`);
  }

  return {
    top: res.normalizedBox.top,
    left: res.normalizedBox.left,
    width: res.normalizedBox.width,
    height: res.normalizedBox.height,
  };
}

export function denormalizeCoordinates(box: NormalizedBox, pageWidth: number, pageHeight: number): RawBox {
  return CoordinateNormalizer.denormalize(box, pageWidth, pageHeight);
}
