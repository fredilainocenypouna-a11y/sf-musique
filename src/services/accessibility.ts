/** Réglages d'accessibilité : taille du texte, animations réduites, contraste renforcé. */
export interface A11yPrefs {
  textScale: 100 | 115 | 130;
  reduceMotion: boolean;
  highContrast: boolean;
}
export const TEXT_SCALES: A11yPrefs['textScale'][] = [100, 115, 130];
const KEY = 'sf_a11y_v1';

export function sanitizeA11y(raw: any): A11yPrefs {
  const scale = TEXT_SCALES.includes(raw?.textScale) ? raw.textScale : 100;
  return { textScale: scale, reduceMotion: raw?.reduceMotion === true, highContrast: raw?.highContrast === true };
}

let prefs: A11yPrefs | null = null;

export function getA11y(): A11yPrefs {
  if (prefs) return prefs;
  try {
    prefs = sanitizeA11y(JSON.parse(localStorage.getItem(KEY) || 'null'));
  } catch {
    prefs = sanitizeA11y(null);
  }
  return prefs;
}

/** Applique les réglages à la page (taille du texte et classes utilisées par la feuille de style). */
export function applyAccessibility(p: A11yPrefs = getA11y()): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.fontSize = p.textScale === 100 ? '' : `${p.textScale}%`;
  root.classList.toggle('sf-reduce-motion', p.reduceMotion);
  root.classList.toggle('sf-contrast', p.highContrast);
}

export function setA11y(patch: Partial<A11yPrefs>): A11yPrefs {
  prefs = sanitizeA11y({ ...getA11y(), ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
  applyAccessibility(prefs);
  return prefs;
}

export const exportA11y = (): A11yPrefs => ({ ...getA11y() });
export const restoreA11y = (raw: unknown) => void setA11y(sanitizeA11y(raw));
