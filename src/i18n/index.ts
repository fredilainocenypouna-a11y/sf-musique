import { useSyncExternalStore } from 'react';
import { EN } from './en';

/**
 * Interface bilingue français / anglais.
 * Le français est la langue d'origine : t('Texte en français') renvoie le texte tel quel en français,
 * et sa traduction anglaise quand l'anglais est choisi. Un texte sans traduction reste en français (jamais de trou).
 */
export type Lang = 'fr' | 'en';
export type LangChoice = 'auto' | Lang;

const KEY = 'sf_lang_v1';
let choice: LangChoice = 'auto';
try {
  const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
  if (raw === 'fr' || raw === 'en' || raw === 'auto') choice = raw;
} catch {
  // ignore
}
const listeners = new Set<() => void>();

/** « auto » suit la langue de Windows : français si elle est française, sinon anglais. */
export function resolveLang(c: LangChoice, nav?: string): Lang {
  if (c === 'fr' || c === 'en') return c;
  const l = (nav ?? (typeof navigator !== 'undefined' ? navigator.language : 'fr') ?? 'fr').toLowerCase();
  return l.startsWith('fr') ? 'fr' : 'en';
}

let current: Lang = resolveLang(choice);

export const getLangChoice = (): LangChoice => choice;
export const getLang = (): Lang => current;

export function setLangChoice(c: LangChoice): void {
  choice = c;
  current = resolveLang(c);
  try {
    localStorage.setItem(KEY, c);
  } catch {
    // ignore
  }
  try {
    document.documentElement.lang = current;
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** Traduit un texte français. Les `{nom}` sont remplacés par les valeurs données. */
export function t(fr: string, vars?: Record<string, string | number>): string {
  let out = current === 'en' ? EN[fr] ?? fr : fr;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

/** Pluriel : « {n} titre » / « {n} titres ». En français 0 et 1 sont au singulier, en anglais seul 1 l'est. */
export function tn(n: number, one: string, many: string, vars?: Record<string, string | number>): string {
  const plural = current === 'en' ? n !== 1 : n > 1;
  return t(plural ? many : one, { n, ...vars });
}

/** Langue des dates et des nombres. */
export const locale = (): string => (current === 'en' ? 'en-US' : 'fr-FR');

/** Fait réafficher le composant quand la langue change. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}

try {
  if (typeof document !== 'undefined') document.documentElement.lang = current;
} catch {
  // ignore
}
