/**
 * DocSahayak Precision Unit & Dimension Converter
 */

export const DPI_OPTIONS = [72, 150, 200, 300, 600];
export const DEFAULT_DPI = 300;

export const UNITS = {
  CM: 'cm',
  MM: 'mm',
  INCH: 'in',
  PX: 'px',
};

/**
 * Convert any unit into pixel count given a DPI
 */
export const toPixels = (value, unit = UNITS.CM, dpi = DEFAULT_DPI) => {
  const num = parseFloat(value) || 0;
  if (num <= 0) return 0;

  const normalizedUnit = String(unit || '').toLowerCase();

  switch (normalizedUnit) {
    case UNITS.CM:
      return Math.round((num / 2.54) * dpi);
    case UNITS.MM:
      return Math.round((num / 25.4) * dpi);
    case UNITS.INCH:
    case 'inch':
    case 'inches':
      return Math.round(num * dpi);
    case UNITS.PX:
    default:
      return Math.round(num);
  }
};

/**
 * Convert pixels back to a target measurement unit
 */
export const fromPixels = (pixels, targetUnit = UNITS.CM, dpi = DEFAULT_DPI) => {
  const px = parseFloat(pixels) || 0;
  if (px <= 0) return 0;

  const normalizedUnit = String(targetUnit || '').toLowerCase();

  switch (normalizedUnit) {
    case UNITS.CM:
      return Number(((px / dpi) * 2.54).toFixed(2));
    case UNITS.MM:
      return Number(((px / dpi) * 25.4).toFixed(1));
    case UNITS.INCH:
    case 'inch':
    case 'inches':
      return Number((px / dpi).toFixed(2));
    case UNITS.PX:
    default:
      return Math.round(px);
  }
};

/**
 * Format bytes to human-readable size string
 */
export const formatFileSize = (bytes) => {
  if (!bytes || isNaN(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${size.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
};

/**
 * Format dimension string
 */
export const formatDimensions = (width, height, unit = UNITS.PX) => {
  return `${width} × ${height} ${unit}`;
};
