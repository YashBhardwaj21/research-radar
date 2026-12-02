export type CoordinateOrigin = 'TOPLEFT' | 'BOTTOMLEFT';

export type CoordinateUnit = 'pt' | 'px' | 'mm' | 'in' | 'source';

export interface DoclingBoundingBox {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface PageGeometry {
  pageNumber: number;
  width: number;
  height: number;
  units: CoordinateUnit;
  rotationDegrees?: number;
  cropBoxOffset?: { x: number; y: number };
  /**
   * Set true only when incoming coordinates are in unrotated PDF user-space
   * and need to be mapped into the displayed rotated frame.
   */
  inUnrotatedUserSpace?: boolean;
}

export interface RawCoordinateProvenance {
  bbox: DoclingBoundingBox;
  coordOrigin: CoordinateOrigin;
  units: CoordinateUnit;
  pageGeometry: PageGeometry;
}

export interface CanonicalNormalizedBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface NormalizedProvenance {
  valid: boolean;
  raw: RawCoordinateProvenance;
  normalizedBox?: CanonicalNormalizedBox;
  coordinateSystem: {
    origin: 'TOPLEFT';
    units: 'normalized';
    transformVersion: string;
  };
  warnings: string[];
}

const KNOWN_UNITS = new Set<CoordinateUnit>(['pt', 'px', 'mm', 'in', 'source']);
const BOUNDS_TOLERANCE_RATIO = 0.02;
const TRANSFORM_VERSION = '1.0.0';

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export class CoordinateNormalizer {
  /**
   * Normalizes Docling-convention BoundingBox(l, t, r, b) into canonical TOPLEFT [0, 1] coordinates.
   * Preserves raw provenance and never silently invents valid geometry for invalid inputs.
   */
  public static normalize(input: RawCoordinateProvenance): NormalizedProvenance {
    const warnings: string[] = [];
    const { bbox, coordOrigin, units, pageGeometry } = input;

    const baseResult = (valid: boolean, normalizedBox?: CanonicalNormalizedBox): NormalizedProvenance => ({
      valid,
      raw: input,
      normalizedBox,
      coordinateSystem: {
        origin: 'TOPLEFT',
        units: 'normalized',
        transformVersion: TRANSFORM_VERSION,
      },
      warnings,
    });

    // 1. Validate page number, dimensions, and units
    if (!Number.isInteger(pageGeometry.pageNumber) || pageGeometry.pageNumber < 1) {
      warnings.push(`Invalid 1-based pageNumber: ${pageGeometry.pageNumber}`);
      return baseResult(false);
    }

    if (!KNOWN_UNITS.has(units)) {
      warnings.push(`Unknown coordinate unit: "${String(units)}"`);
      return baseResult(false);
    }

    const { width: pageW, height: pageH } = pageGeometry;
    if (!Number.isFinite(pageW) || !Number.isFinite(pageH) || pageW <= 0 || pageH <= 0) {
      warnings.push(`Missing or invalid page dimensions: ${pageW}x${pageH}`);
      return baseResult(false);
    }

    // 2. Validate finite bbox values
    if (
      !Number.isFinite(bbox.l) ||
      !Number.isFinite(bbox.t) ||
      !Number.isFinite(bbox.r) ||
      !Number.isFinite(bbox.b)
    ) {
      warnings.push('Bounding box contains non-finite coordinates.');
      return baseResult(false);
    }

    // 3. Apply CropBox offset if provided
    const offsetX = pageGeometry.cropBoxOffset?.x || 0;
    const offsetY = pageGeometry.cropBoxOffset?.y || 0;
    let l = bbox.l - offsetX;
    let r = bbox.r - offsetX;
    let t = bbox.t - offsetY;
    let b = bbox.b - offsetY;

    // 4. Convert BOTTOMLEFT -> TOPLEFT using Docling's exact formula:
    //    t_new = H - t_old, b_new = H - b_old
    if (coordOrigin === 'BOTTOMLEFT') {
      const tNew = pageH - t;
      const bNew = pageH - b;
      t = tNew;
      b = bNew;
    }

    // Validate directional order in TOPLEFT (l < r and t < b)
    if (r < l || b < t) {
      warnings.push(`Negative bounding box dimensions in TOPLEFT frame: l=${l}, t=${t}, r=${r}, b=${b}`);
      return baseResult(false);
    }

    if (r === l || b === t) {
      warnings.push(`Zero-sized bounding box: width=${r - l}, height=${b - t}`);
      return baseResult(false);
    }

    // 5. Apply affine page rotation ONLY if coordinates are in unrotated PDF user-space
    let dispW = pageW;
    let dispH = pageH;
    const rot = (((pageGeometry.rotationDegrees || 0) % 360) + 360) % 360;

    if (pageGeometry.inUnrotatedUserSpace && rot !== 0) {
      const corners: Array<[number, number]> = [
        [l, t],
        [r, t],
        [r, b],
        [l, b],
      ];

      let transformed: Array<[number, number]>;
      if (rot === 90) {
        dispW = pageH;
        dispH = pageW;
        transformed = corners.map(([x, y]) => [pageH - y, x]);
      } else if (rot === 180) {
        transformed = corners.map(([x, y]) => [pageW - x, pageH - y]);
      } else if (rot === 270) {
        dispW = pageH;
        dispH = pageW;
        transformed = corners.map(([x, y]) => [y, pageW - x]);
      } else {
        const rad = (rot * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        transformed = corners.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos]);
      }

      l = Math.min(...transformed.map(([x]) => x));
      r = Math.max(...transformed.map(([x]) => x));
      t = Math.min(...transformed.map(([, y]) => y));
      b = Math.max(...transformed.map(([, y]) => y));
    }

    // 6. Check page bounds (clamp slight overshoot within tolerance, reject significant overshoot)
    const tolX = dispW * BOUNDS_TOLERANCE_RATIO;
    const tolY = dispH * BOUNDS_TOLERANCE_RATIO;

    if (l < -tolX || r > dispW + tolX || t < -tolY || b > dispH + tolY) {
      warnings.push(
        `Bounding box significantly outside page bounds (${dispW}x${dispH}): [${l}, ${t}, ${r}, ${b}]`
      );
      return baseResult(false);
    }

    if (l < 0 || r > dispW || t < 0 || b > dispH) {
      warnings.push('Bounding box slightly outside page bounds; clamped within tolerance.');
      l = Math.max(0, Math.min(l, dispW));
      r = Math.max(0, Math.min(r, dispW));
      t = Math.max(0, Math.min(t, dispH));
      b = Math.max(0, Math.min(b, dispH));
    }

    const left = round4(l / dispW);
    const right = round4(r / dispW);
    const top = round4(t / dispH);
    const bottom = round4(b / dispH);
    const width = round4(right - left);
    const height = round4(bottom - top);

    if (width <= 0 || height <= 0 || left < 0 || right > 1 || top < 0 || bottom > 1) {
      warnings.push('Normalized box collapsed or exceeded [0, 1] bounds.');
      return baseResult(false);
    }

    return baseResult(true, { left, top, right, bottom, width, height });
  }

  public static denormalize(
    box: { left: number; top: number; width: number; height: number },
    pageWidth: number,
    pageHeight: number
  ): { x0: number; y0: number; x1: number; y1: number } {
    return {
      x0: Math.round(box.left * pageWidth),
      y0: Math.round(box.top * pageHeight),
      x1: Math.round((box.left + box.width) * pageWidth),
      y1: Math.round((box.top + box.height) * pageHeight),
    };
  }
}
