/**
 * Thème de SF Musique : palettes d'accent et teintes saisonnières.
 *
 * L'application garde un fond neutre (graphite) et ne change que la couleur
 * d'accent, comme le font les grandes applications de musique. Les thèmes
 * saisonniers ne repeignent jamais toute l'interface : une ligne discrète,
 * une texture et une bannière suffisent.
 */

export type AccentId = 'azure' | 'violet' | 'emerald' | 'sunset' | 'rose' | 'gold' | 'mono' | 'custom';

export interface AccentPalette {
  id: AccentId;
  label: string;
  accent: string;
  accent2: string;
  deep: string;
  violet: string;
  soft: string;
}

export interface AccentPref {
  id: AccentId;
  custom: string;
}

export const ACCENT_KEY = 'sf_accent_v1';
export const DEFAULT_ACCENT: AccentPref = { id: 'azure', custom: '#2f6bff' };

export const ACCENTS: AccentPalette[] = [
  { id: 'azure', label: 'Azur', accent: '#2f6bff', accent2: '#38bdf8', deep: '#1d4ed8', violet: '#7c5cff', soft: '#93c5fd' },
  { id: 'violet', label: 'Violet', accent: '#7c5cff', accent2: '#c084fc', deep: '#5b21b6', violet: '#a855f7', soft: '#ddd6fe' },
  { id: 'emerald', label: 'Émeraude', accent: '#10b981', accent2: '#5eead4', deep: '#047857', violet: '#0ea5e9', soft: '#a7f3d0' },
  { id: 'sunset', label: 'Coucher de soleil', accent: '#f97316', accent2: '#fbbf24', deep: '#c2410c', violet: '#e11d48', soft: '#fed7aa' },
  { id: 'rose', label: 'Rose', accent: '#ec4899', accent2: '#fb7185', deep: '#9d174d', violet: '#8b5cf6', soft: '#fbcfe8' },
  { id: 'gold', label: 'Or', accent: '#d4a72c', accent2: '#f6d365', deep: '#92700f', violet: '#b45309', soft: '#fde68a' },
  { id: 'mono', label: 'Graphite', accent: '#64748b', accent2: '#cbd5e1', deep: '#334155', violet: '#475569', soft: '#e2e8f0' },
];

export function loadAccentPref(): AccentPref {
  try {
    const raw = JSON.parse(localStorage.getItem(ACCENT_KEY) || 'null');
    if (raw && typeof raw.id === 'string') {
      return { id: raw.id as AccentId, custom: typeof raw.custom === 'string' && /^#[0-9a-f]{6}$/i.test(raw.custom) ? raw.custom : DEFAULT_ACCENT.custom };
    }
  } catch {
    // préférence illisible : on garde la palette par défaut
  }
  return DEFAULT_ACCENT;
}

export function saveAccentPref(pref: AccentPref): void {
  try {
    localStorage.setItem(ACCENT_KEY, JSON.stringify(pref));
  } catch {
    // stockage plein : sans importance
  }
  window.dispatchEvent(new Event('sf_accent_changed'));
}

/* ---------- Couleurs dérivées d'une teinte personnalisée ---------- */

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { h: 220, s: 100, l: 59 };
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 220, s: 0, l: Math.round(l * 100) };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: Math.round(h * 60), s: Math.round(s * 100), l: Math.round(l * 100) };
}

const hsl = (h: number, s: number, l: number) =>
  `hsl(${((h % 360) + 360) % 360} ${Math.min(100, Math.max(0, s))}% ${Math.min(96, Math.max(4, l))}%)`;

/** Construit une palette cohérente à partir d'une seule couleur choisie. */
export function paletteFromHex(hex: string): AccentPalette {
  const { h, s, l } = hexToHsl(hex);
  const sat = Math.max(45, s);
  return {
    id: 'custom',
    label: 'Personnalisé',
    accent: hex,
    accent2: hsl(h + 32, sat, Math.min(78, l + 16)),
    deep: hsl(h - 6, sat, Math.max(22, l - 16)),
    violet: hsl(h + 58, sat, Math.min(70, l + 6)),
    soft: hsl(h + 10, Math.max(35, s - 20), Math.min(88, l + 32)),
  };
}

export function resolveAccent(pref: AccentPref): AccentPalette {
  if (pref.id === 'custom') return paletteFromHex(pref.custom);
  return ACCENTS.find((a) => a.id === pref.id) || ACCENTS[0];
}

/** Pose la palette sur `<html>` ; les classes Tailwind `sf-accent` suivent la variable. */
export function applyAccent(pref: AccentPref): AccentPalette {
  const palette = resolveAccent(pref);
  const root = document.documentElement;
  root.style.setProperty('--color-sf-accent', palette.accent);
  root.style.setProperty('--color-sf-accent-2', palette.accent2);
  root.style.setProperty('--color-sf-accent-deep', palette.deep);
  root.style.setProperty('--color-sf-violet', palette.violet);
  root.style.setProperty('--color-sf-accent-soft', palette.soft);
  root.dataset.sfAccent = palette.id;
  return palette;
}
