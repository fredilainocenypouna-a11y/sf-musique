/**
 * Extrait deux couleurs dominantes d'une pochette pour le dégradé « héros ».
 * Les images distantes sont lues avec CORS ; si le serveur le refuse, on
 * retombe sur une teinte stable dérivée du titre (jamais d'image cassée).
 */

const cache = new Map<string, [string, string]>();

function huePalette(seed: number): [string, string] {
  const h = seed % 360;
  return [`hsl(${h} 62% 34%)`, `hsl(${(h + 46) % 360} 68% 22%)`];
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Teinte de secours, déterministe : la même pochette garde la même ambiance. */
export function fallbackPalette(seed: string): [string, string] {
  return huePalette(hash(seed));
}

export function cachedPalette(src: string | undefined): [string, string] | null {
  if (!src) return null;
  return cache.get(src) || null;
}

/**
 * Hôtes qui répondent avec `Access-Control-Allow-Origin` (vérifié le 4 décembre 2026).
 * Tenter la lecture sur les autres ferait écrire une erreur CORS dans la console
 * pour un simple confort visuel : on utilise alors directement la teinte de secours.
 */
const CORS_HOSTS = /(^|\.)(ytimg\.com|youtube\.com|jamendo\.com|wikimedia\.org|ccmixter\.org)$/i;

export function canReadPixels(src: string): boolean {
  try {
    return CORS_HOSTS.test(new URL(src).hostname);
  } catch {
    return false;
  }
}

/** Renvoie [couleur1, couleur2] ou null si l'image ne peut pas être analysée. */
export async function extractPalette(src: string): Promise<[string, string] | null> {
  const known = cache.get(src);
  if (known) return known;
  if (typeof document === 'undefined') return null;
  if (!canReadPixels(src)) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    let settled = false;
    const done = (value: [string, string] | null) => {
      if (settled) return;
      settled = true;
      if (value) cache.set(src, value);
      resolve(value);
    };

    img.onload = () => {
      try {
        const size = 28;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return done(null);
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        // Regroupe les pixels par tranche de teinte, en ignorant le blanc, le noir
        // et les gris (une pochette monochrome n'a pas de couleur à extraire).
        const buckets = new Map<number, { n: number; h: number; s: number; l: number }>();
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i] / 255;
          const g = data[i + 1] / 255;
          const b = data[i + 2] / 255;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const l = (max + min) / 2;
          const d = max - min;
          if (d < 0.12 || l < 0.12 || l > 0.9) continue;
          const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
          if (s < 0.18) continue;
          let h: number;
          if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
          else if (max === g) h = (b - r) / d + 2;
          else h = (r - g) / d + 4;
          h *= 60;
          const key = Math.round(h / 24) % 15;
          const cur = buckets.get(key) || { n: 0, h: 0, s: 0, l: 0 };
          cur.n += 1;
          cur.h += h;
          cur.s += s;
          cur.l += l;
          buckets.set(key, cur);
        }

        const ranked = Array.from(buckets.values())
          .filter((b) => b.n >= 6)
          .sort((a, b) => b.n - a.n);
        if (ranked.length === 0) return done(null);

        const first = ranked[0];
        const second = ranked[1] || ranked[0];
        const c1 = `hsl(${Math.round(first.h / first.n)} ${Math.round(Math.min(80, (first.s / first.n) * 100))}% ${Math.round(Math.min(48, Math.max(20, (first.l / first.n) * 100)))}%)`;
        const c2 = `hsl(${Math.round(second.h / second.n)} ${Math.round(Math.min(76, (second.s / second.n) * 100))}% ${Math.round(Math.min(36, Math.max(12, (second.l / second.n) * 100 - 8)))}%)`;
        done([c1, c2]);
      } catch {
        // Canvas « tainted » (serveur sans CORS) : on utilisera la teinte de secours
        done(null);
      }
    };
    img.onerror = () => done(null);
    window.setTimeout(() => done(null), 3500);
    img.src = src;
  });
}
