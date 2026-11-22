import { t as tr } from '../i18n';
/**
 * Télévision en direct : lecture de listes M3U (chaînes IP).
 * L'application ne fournit aucune chaîne par elle-même. Elle lit :
 *  - les listes publiques de l'annuaire libre iptv-org (chaînes diffusées gratuitement par leurs éditeurs),
 *  - les listes M3U que l'utilisateur ajoute lui-même (lien ou fichier), par exemple celles de son abonnement.
 */

export interface TvChannel {
  id: string;
  name: string;
  url: string;
  logo?: string;
  group?: string;
}

export interface TvList {
  id: string;
  name: string;
  url: string;
}

export const MAX_CHANNELS = 5000;
const DIRECTORY = 'https://iptv-org.github.io/iptv';

export const TV_COUNTRIES: { code: string; label: string }[] = [
  { code: 'cg', label: 'Congo' },
  { code: 'cd', label: 'RD Congo' },
  { code: 'cm', label: 'Cameroun' },
  { code: 'ga', label: 'Gabon' },
  { code: 'ci', label: "Côte d'Ivoire" },
  { code: 'sn', label: 'Sénégal' },
  { code: 'ml', label: 'Mali' },
  { code: 'bj', label: 'Bénin' },
  { code: 'tg', label: 'Togo' },
  { code: 'bf', label: 'Burkina Faso' },
  { code: 'gn', label: 'Guinée' },
  { code: 'ao', label: 'Angola' },
  { code: 'ng', label: 'Nigeria' },
  { code: 'gh', label: 'Ghana' },
  { code: 'za', label: 'Afrique du Sud' },
  { code: 'ma', label: 'Maroc' },
  { code: 'dz', label: 'Algérie' },
  { code: 'tn', label: 'Tunisie' },
  { code: 'mg', label: 'Madagascar' },
  { code: 'fr', label: 'France' },
  { code: 'be', label: 'Belgique' },
  { code: 'ch', label: 'Suisse' },
  { code: 'ca', label: 'Canada' },
  { code: 'us', label: 'États-Unis' },
  { code: 'uk', label: 'Royaume-Uni' },
  { code: 'pt', label: 'Portugal' },
  { code: 'br', label: 'Brésil' },
];

export const TV_CATEGORIES: { id: string; label: string }[] = [
  { id: 'news', label: 'Actualités' },
  { id: 'sports', label: 'Sport' },
  { id: 'music', label: 'Musique' },
  { id: 'movies', label: 'Films' },
  { id: 'kids', label: 'Enfants' },
  { id: 'religious', label: 'Religion' },
  { id: 'documentary', label: 'Documentaires' },
  { id: 'entertainment', label: 'Divertissement' },
];

/** Adresse de la liste publique d'un pays ou d'une catégorie. */
export function directoryUrl(kind: 'countries' | 'categories', id: string): string | null {
  if (kind === 'countries' && TV_COUNTRIES.some((c) => c.code === id)) return `${DIRECTORY}/countries/${id}.m3u`;
  if (kind === 'categories' && TV_CATEGORIES.some((c) => c.id === id)) return `${DIRECTORY}/categories/${id}.m3u`;
  return null;
}

/** Court identifiant stable dérivé de l'adresse du flux. */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const isHttp = (u: string) => /^https?:\/\/[^\s]+$/i.test(u) && u.length <= 2000;

/** Sépare « attributs, Nom de la chaîne » en ignorant les virgules entre guillemets. */
function splitInfo(info: string): { attrs: string; name: string } {
  let quoted = false;
  let cut = -1;
  for (let i = 0; i < info.length; i++) {
    const c = info[i];
    if (c === '"') quoted = !quoted;
    else if (c === ',' && !quoted) {
      cut = i;
      break;
    }
  }
  return cut < 0 ? { attrs: info, name: '' } : { attrs: info.slice(0, cut), name: info.slice(cut + 1) };
}

/** Lit un fichier M3U/M3U8 et renvoie les chaînes valides (http/https uniquement, sans doublon). */
export function parseM3U(text: string): TvChannel[] {
  if (typeof text !== 'string') return [];
  const out: TvChannel[] = [];
  const seen = new Set<string>();
  let pending: { name: string; logo?: string; group?: string } | null = null;

  for (const raw of text.split(/\r?\n/)) {
    if (out.length >= MAX_CHANNELS) break;
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      const { attrs, name } = splitInfo(line.slice(line.indexOf(':') + 1));
      const get = (k: string) => {
        const m = attrs.match(new RegExp(`${k}="([^"]*)"`, 'i'));
        return m ? m[1].trim() : '';
      };
      const logo = get('tvg-logo');
      pending = {
        name: (name.trim() || get('tvg-name')).slice(0, 120),
        logo: isHttp(logo) ? logo : undefined,
        group: get('group-title').slice(0, 60) || undefined,
      };
      continue;
    }
    if (line.startsWith('#')) continue; // #EXTM3U, #EXTVLCOPT, etc.
    if (!isHttp(line)) {
      pending = null;
      continue;
    }
    if (seen.has(line)) {
      pending = null;
      continue;
    }
    seen.add(line);
    out.push({
      id: `tv_${hash(line)}`,
      name: pending?.name || line.replace(/^https?:\/\//i, '').split(/[/?]/)[0],
      url: line,
      logo: pending?.logo,
      group: pending?.group,
    });
    pending = null;
  }
  return out;
}

/** Retire les mentions techniques du nom d'une chaîne : « TF1 (720p) [Geo-blocked] » → « TF1 ». */
export function cleanName(name: string): string {
  return name.replace(/\s*[([](?:\d{3,4}[pi]|geo-blocked|not 24\/7)[)\]]\s*/gi, ' ').replace(/\s+/g, ' ').trim() || name;
}

/** Indique les mentions importantes à garder visibles. */
export function channelNotes(name: string): string[] {
  const notes: string[] = [];
  if (/geo-?blocked/i.test(name)) notes.push('Bloquée dans certains pays');
  if (/not 24\/7/i.test(name)) notes.push('Pas diffusée en continu');
  return notes;
}

export const isHls = (url: string) => /\.m3u8(\?|#|$)/i.test(url) || /\/hls\//i.test(url) || /m3u8/i.test(url);

// ---------- Stockage local ----------
const LISTS_KEY = 'sf_tv_lists_v1';
const FAVS_KEY = 'sf_tv_favs_v1';
const LAST_KEY = 'sf_tv_last_v1';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // stockage plein : on ignore
  }
}

const cleanChannel = (c: any): TvChannel | null =>
  c && typeof c.name === 'string' && typeof c.url === 'string' && isHttp(c.url)
    ? { id: `tv_${hash(c.url)}`, name: c.name.slice(0, 120), url: c.url, logo: isHttp(c.logo || '') ? c.logo : undefined, group: typeof c.group === 'string' ? c.group.slice(0, 60) : undefined }
    : null;

/** Listes ajoutées par l'utilisateur. Leurs adresses peuvent contenir un mot de passe : elles ne sont jamais incluses dans la sauvegarde. */
export const getLists = (): TvList[] =>
  (read<any[]>(LISTS_KEY, []) || [])
    .filter((l) => l && typeof l.id === 'string' && typeof l.name === 'string' && typeof l.url === 'string' && isHttp(l.url))
    .map((l) => ({ id: l.id, name: l.name.slice(0, 60), url: l.url }));

export function addList(name: string, url: string): TvList[] {
  const u = url.trim();
  if (!isHttp(u)) throw new Error(tr("L'adresse doit commencer par http:// ou https://"));
  const lists = getLists().filter((l) => l.url !== u);
  lists.push({ id: `l_${hash(u)}`, name: name.trim().slice(0, 60) || 'Ma liste', url: u });
  write(LISTS_KEY, lists);
  return lists;
}

export function removeList(id: string): TvList[] {
  const lists = getLists().filter((l) => l.id !== id);
  write(LISTS_KEY, lists);
  return lists;
}

export const getFavorites = (): TvChannel[] =>
  (read<any[]>(FAVS_KEY, []) || []).map(cleanChannel).filter((c): c is TvChannel => !!c).slice(0, 300);

export function toggleFavorite(c: TvChannel): TvChannel[] {
  const favs = getFavorites();
  const next = favs.some((f) => f.id === c.id) ? favs.filter((f) => f.id !== c.id) : [c, ...favs];
  write(FAVS_KEY, next.slice(0, 300));
  return next.slice(0, 300);
}

export const getLast = (): TvChannel | null => cleanChannel(read<any>(LAST_KEY, null));
export const setLast = (c: TvChannel) => write(LAST_KEY, c);

/** Les favoris (sans les adresses privées des listes) pour la sauvegarde. */
export function exportTvFavorites(): TvChannel[] {
  return getFavorites();
}

export function restoreTvFavorites(raw: unknown): void {
  if (!Array.isArray(raw)) return;
  const merged = [...getFavorites()];
  for (const r of raw) {
    const c = cleanChannel(r);
    if (c && !merged.some((m) => m.id === c.id)) merged.push(c);
  }
  write(FAVS_KEY, merged.slice(0, 300));
}


// ---------- Chaînes masquées (« ne marche pas ») et mode stabilité ----------
const DEAD_KEY = 'sf_tv_dead_v1';
const STABLE_KEY = 'sf_tv_stable_v1';
const MAX_DEAD = 3000;

export const getDead = (): Set<string> =>
  new Set((read<any[]>(DEAD_KEY, []) || []).filter((x) => typeof x === 'string' && /^tv_[a-z0-9]{1,12}$/.test(x)).slice(0, MAX_DEAD));

export function markDead(id: string): Set<string> {
  const dead = getDead();
  if (/^tv_[a-z0-9]{1,12}$/.test(id)) dead.add(id);
  write(DEAD_KEY, Array.from(dead).slice(-MAX_DEAD));
  return dead;
}
export function unmarkDead(id: string): Set<string> {
  const dead = getDead();
  dead.delete(id);
  write(DEAD_KEY, Array.from(dead));
  return dead;
}
export function clearDead(): Set<string> {
  write(DEAD_KEY, []);
  return new Set();
}

/** Mode stabilité : le lecteur garde plus de vidéo d'avance (utile sur une connexion faible). */
export const getStable = (): boolean => read<boolean>(STABLE_KEY, false) === true;
export const setStable = (on: boolean) => write(STABLE_KEY, on);

export function exportTvExtras() {
  return { dead: Array.from(getDead()), stable: getStable() };
}
export function restoreTvExtras(raw: any): void {
  if (!raw || typeof raw !== 'object') return;
  const dead = getDead();
  for (const x of Array.isArray(raw.dead) ? raw.dead : []) if (typeof x === 'string' && /^tv_[a-z0-9]{1,12}$/.test(x)) dead.add(x);
  write(DEAD_KEY, Array.from(dead).slice(-MAX_DEAD));
  if (typeof raw.stable === 'boolean') setStable(raw.stable);
}

// ---------- Chargement d'une liste ----------
export async function loadPlaylist(url: string, signal?: AbortSignal): Promise<TvChannel[]> {
  if (!isHttp(url)) throw new Error(tr("Adresse non valide."));
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if ((e as any)?.name === 'AbortError') throw e;
    throw new Error(tr("Connexion impossible : vérifie ta connexion Internet."));
  }
  if (!res.ok) throw new Error(`La liste n'a pas pu être chargée (code ${res.status}).`);
  const text = await res.text();
  if (!/#EXTM3U|#EXTINF/i.test(text.slice(0, 5000))) throw new Error(tr("Ce lien ne contient pas une liste de chaînes (format M3U attendu)."));
  const channels = parseM3U(text);
  if (channels.length === 0) throw new Error(tr("Aucune chaîne lisible dans cette liste."));
  return channels;
}
