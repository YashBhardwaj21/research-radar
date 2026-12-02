/**
 * Utility to calculate dynamic publication year ranges.
 * Uses a default `now = new Date()` that can be overridden for deterministic testing.
 */
export function getPublicationYearRange(years: number, now = new Date()): { yearFrom: number; yearTo: number } {
  const currentYear = now.getFullYear();
  return {
    yearFrom: currentYear - years,
    yearTo: currentYear,
  };
}
