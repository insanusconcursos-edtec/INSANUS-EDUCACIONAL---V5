const DEFAULT_THEME_HEX = '#EF4444';
const DARK_FG_HEX = '#09090B';
const LIGHT_FG_HEX = '#FFFFFF';

export interface PlanThemeContrast {
  hex: string;
  rgb: string;
  foreground: '#09090B' | '#FFFFFF';
  mutedForeground: string;
  isLight: boolean;
}

/**
 * Normalizes 3-digit or 6-digit hex strings into a valid `#RRGGBB` string.
 */
export function normalizeHexColor(input?: string | null, fallback = DEFAULT_THEME_HEX): string {
  if (!input || typeof input !== 'string') return fallback;
  const trimmed = input.trim();
  const shortMatch = /^#?([a-f\d])([a-f\d])([a-f\d])$/i.exec(trimmed);
  if (shortMatch) {
    return `#${shortMatch[1]}${shortMatch[1]}${shortMatch[2]}${shortMatch[2]}${shortMatch[3]}${shortMatch[3]}`.toUpperCase();
  }
  const fullMatch = /^#?([a-f\d]{6})$/i.exec(trimmed);
  if (fullMatch) {
    return `#${fullMatch[1]}`.toUpperCase();
  }
  return fallback;
}

function parseHexToRgbTuple(hex: string): [number, number, number] {
  const normalized = normalizeHexColor(hex);
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return [r, g, b];
}

/**
 * Computes WCAG 2.1 relative luminance for an sRGB channel tuple.
 */
function getRelativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function getContrastRatio(l1: number, l2: number): number {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const WHITE_LUMINANCE = 1;
const DARK_LUMINANCE = getRelativeLuminance(9, 9, 11);

/**
 * Returns optimal accessible foreground color (`#09090B` or `#FFFFFF`) and RGB tokens
 * for any plan theme color using WCAG 2.1 contrast ratios.
 */
export function getPlanThemeContrast(input?: string | null): PlanThemeContrast {
  const hex = normalizeHexColor(input);
  const [r, g, b] = parseHexToRgbTuple(hex);
  const bgLuminance = getRelativeLuminance(r, g, b);

  const contrastWithWhite = getContrastRatio(bgLuminance, WHITE_LUMINANCE);
  const contrastWithDark = getContrastRatio(bgLuminance, DARK_LUMINANCE);

  const isLight = contrastWithDark > contrastWithWhite;

  return {
    hex,
    rgb: `${r}, ${g}, ${b}`,
    foreground: isLight ? DARK_FG_HEX : LIGHT_FG_HEX,
    mutedForeground: isLight ? 'rgba(9, 9, 11, 0.72)' : 'rgba(255, 255, 255, 0.78)',
    isLight
  };
}
