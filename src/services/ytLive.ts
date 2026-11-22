import { t as tr } from '../i18n';
import { YoutubeApiError, hasYoutubeKey, youtubeApi } from './youtubeKeys';
/**
 * Directs YouTube dans l'onglet TV.
 * On utilise le lecteur officiel de YouTube (« embed »). Pour une chaîne, l'adresse
 * /embed/live_stream?channel=UC… affiche toujours le direct en cours, même quand YouTube change l'identifiant de la vidéo.
 * Les chaînes du catalogue sont retrouvées par leur @nom avec la clé YouTube de l'utilisateur (1 unité de quota, puis gardé en mémoire),
 * et le nom trouvé est comparé au nom attendu : on n'affiche jamais une chaîne qui ne correspond pas.
 */

export type YtLang = 'fr' | 'en' | 'ko' | 'any';
export type YtCat = 'info' | 'sport' | 'fun';

export interface YtLiveChannel {
  id: string;
  name: string;
  lang: YtLang;
  cat: YtCat;
  handle: string; // @nom de la chaîne
  match: string[]; // le nom de la chaîne trouvée doit contenir l'un de ces mots (minuscules)
  note?: string;
}

const c = (id: string, name: string, lang: YtLang, cat: YtCat, handle: string, match: string[], note?: string): YtLiveChannel => ({ id, name, lang, cat, handle, match, note });

export const YT_LIVE_CATALOG: YtLiveChannel[] = [
  // Français — info
  c('franceinfo', 'franceinfo', 'fr', 'info', '@franceinfo', ['franceinfo']),
  c('france24-fr', 'FRANCE 24 en français', 'fr', 'info', '@FRANCE24', ['france 24', 'france24']),
  c('bfmtv', 'BFMTV', 'fr', 'info', '@BFMTV', ['bfm']),
  c('lci', 'LCI', 'fr', 'info', '@LCI', ['lci']),
  c('cnews', 'CNEWS', 'fr', 'info', '@CNEWS', ['cnews']),
  c('euronews-fr', 'Euronews en français', 'fr', 'info', '@euronewsfr', ['euronews']),
  c('tv5-info', 'TV5MONDE Info', 'fr', 'info', '@TV5MONDEINFO', ['tv5']),
  c('africanews-fr', 'Africanews en français', 'fr', 'info', '@africanewsfr', ['africanews']),
  c('publicsenat', 'Public Sénat', 'fr', 'info', '@publicsenat', ['sénat', 'senat']),
  c('bfmbusiness', 'BFM Business', 'fr', 'info', '@BFMBusiness', ['bfm']),
  c('europe1', 'Europe 1', 'fr', 'info', '@Europe1', ['europe 1', 'europe1']),
  // Anglais — info
  c('france24-en', 'FRANCE 24 English', 'en', 'info', '@FRANCE24English', ['france 24', 'france24']),
  c('aljazeera-en', 'Al Jazeera English', 'en', 'info', '@aljazeeraenglish', ['al jazeera']),
  c('dw-news', 'DW News', 'en', 'info', '@DWNews', ['dw']),
  c('sky-news', 'Sky News', 'en', 'info', '@SkyNews', ['sky news']),
  c('euronews-en', 'Euronews', 'en', 'info', '@euronews', ['euronews']),
  c('bloomberg', 'Bloomberg Television', 'en', 'info', '@markets', ['bloomberg']),
  c('cna', 'CNA (Channel NewsAsia)', 'en', 'info', '@channelnewsasia', ['cna', 'channel newsasia']),
  c('wion', 'WION', 'en', 'info', '@WIONews', ['wion']),
  c('abc-news', 'ABC News', 'en', 'info', '@ABCNews', ['abc news']),
  c('nbc-news', 'NBC News', 'en', 'info', '@NBCNews', ['nbc news']),
  c('cbs-news', 'CBS News', 'en', 'info', '@CBSNews', ['cbs news']),
  c('trt-world', 'TRT World', 'en', 'info', '@trtworld', ['trt world']),
  c('africanews-en', 'Africanews', 'en', 'info', '@africanews', ['africanews']),
  c('gb-news', 'GB News', 'en', 'info', '@GBNewsOnline', ['gb news']),
  // Anglais — sport (peu de directs permanents gratuits : droits de diffusion)
  c('redbull', 'Red Bull', 'en', 'sport', '@redbull', ['red bull'], 'Direct pendant les événements'),
  c('olympics', 'Olympics', 'en', 'sport', '@olympics', ['olympic'], 'Direct pendant les événements'),
  // Divertissement / ambiance (sans paroles ou multilingue)
  c('lofigirl', 'Lofi Girl', 'any', 'fun', '@LofiGirl', ['lofi girl']),
  c('chillhop', 'Chillhop Music', 'any', 'fun', '@ChillhopMusic', ['chillhop']),
  c('cafe-bgm', 'Cafe Music BGM', 'any', 'fun', '@cafemusicbgmchannel', ['cafe music']),
  c('nasa', 'NASA', 'en', 'fun', '@NASA', ['nasa'], 'Direct permanent depuis l\'espace'),
  c('explore-cams', 'Explore Live Nature Cams', 'any', 'fun', '@ExploreLiveNatureCams', ['explore']),
  // Coréen
  c('ytn', 'YTN 뉴스', 'ko', 'info', '@ytnnews24', ['ytn']),
  c('yonhap', '연합뉴스TV', 'ko', 'info', '@yonhapnewstv', ['연합뉴스', 'yonhap']),
  c('sbs-news', 'SBS 뉴스', 'ko', 'info', '@SBSNEWS', ['sbs']),
  c('mbc-news', 'MBC 뉴스', 'ko', 'info', '@MBCNEWS11', ['mbc']),
  c('kbs-news', 'KBS 뉴스', 'ko', 'info', '@KBSNews', ['kbs']),
  c('jtbc-news', 'JTBC News', 'ko', 'info', '@JTBC_News', ['jtbc']),
  c('arirang', 'Arirang TV', 'ko', 'fun', '@ARIRANGTV', ['arirang'], 'La Corée, en anglais'),
  c('kbs-world', 'KBS WORLD TV', 'ko', 'fun', '@KBSWORLDTV', ['kbs world']),
];

export const YT_LANGS: { id: YtLang | 'all'; label: string }[] = [
  { id: 'all', label: 'Toutes les langues' },
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'English' },
  { id: 'ko', label: '한국어' },
];
export const YT_CATS: { id: YtCat | 'mine' | 'all'; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'info', label: 'Info' },
  { id: 'sport', label: 'Sport' },
  { id: 'fun', label: 'Divertissement' },
  { id: 'mine', label: 'Mes ajouts' },
];

// ---------- Lecture d'un lien ----------
export type YtTarget = { kind: 'channel'; id: string } | { kind: 'handle'; handle: string } | { kind: 'video'; id: string };

const CHANNEL_ID = /^UC[\w-]{22}$/;
const VIDEO_ID = /^[\w-]{11}$/;
const HANDLE = /^@[\w.\-·]{3,60}$/u;

/** Reconnaît un lien YouTube : chaîne (/channel/UC…), @nom, ou vidéo/direct (watch?v=, youtu.be, /live/, /embed/). */
export function parseYoutubeInput(input: string): YtTarget | null {
  if (typeof input !== 'string') return null;
  const text = input.trim();
  if (!text || text.length > 600) return null;
  if (CHANNEL_ID.test(text)) return { kind: 'channel', id: text };
  if (HANDLE.test(text)) return { kind: 'handle', handle: text };

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');
  const parts = url.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be') return parts[0] && VIDEO_ID.test(parts[0]) ? { kind: 'video', id: parts[0] } : null;
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;

  if (parts[0] === 'channel' && parts[1] && CHANNEL_ID.test(parts[1])) return { kind: 'channel', id: parts[1] };
  if (parts[0] && HANDLE.test(decodeURIComponent(parts[0]))) return { kind: 'handle', handle: decodeURIComponent(parts[0]) };
  const v = url.searchParams.get('v');
  if (parts[0] === 'watch' && v && VIDEO_ID.test(v)) return { kind: 'video', id: v };
  if ((parts[0] === 'live' || parts[0] === 'embed' || parts[0] === 'shorts') && parts[1] && VIDEO_ID.test(parts[1])) return { kind: 'video', id: parts[1] };
  return null;
}

const QS = 'autoplay=1&rel=0&modestbranding=1&playsinline=1';
export const embedSrc = (t: { kind: 'channel' | 'video'; id: string }) =>
  t.kind === 'channel'
    ? `https://www.youtube.com/embed/live_stream?channel=${t.id}&${QS}`
    : `https://www.youtube.com/embed/${t.id}?${QS}`;

export const watchUrl = (t: { kind: 'channel' | 'video'; id: string }) =>
  t.kind === 'channel' ? `https://www.youtube.com/channel/${t.id}/live` : `https://www.youtube.com/watch?v=${t.id}`;

// ---------- Stockage ----------
const CACHE_KEY = 'sf_ytlive_cache_v1';
const CUSTOM_KEY = 'sf_ytlive_custom_v1';
const CACHE_TTL = 60 * 24 * 3600 * 1000;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // ignore
  }
}

export interface CustomYtLive {
  id: string; // c_<identifiant>
  name: string;
  target: { kind: 'channel' | 'video'; id: string };
}

export const getCustom = (): CustomYtLive[] =>
  (read<any[]>(CUSTOM_KEY, []) || [])
    .filter(
      (x) =>
        x &&
        typeof x.name === 'string' &&
        x.target &&
        ((x.target.kind === 'channel' && CHANNEL_ID.test(x.target.id)) || (x.target.kind === 'video' && VIDEO_ID.test(x.target.id)))
    )
    .map((x) => ({ id: `c_${x.target.id}`, name: x.name.slice(0, 80), target: { kind: x.target.kind, id: x.target.id } }))
    .slice(0, 100);

export function addCustom(name: string, target: { kind: 'channel' | 'video'; id: string }): CustomYtLive[] {
  const list = getCustom().filter((x) => x.target.id !== target.id);
  list.unshift({ id: `c_${target.id}`, name: name.trim().slice(0, 80) || 'Direct YouTube', target });
  write(CUSTOM_KEY, list.slice(0, 100));
  return list.slice(0, 100);
}
export function removeCustom(id: string): CustomYtLive[] {
  const list = getCustom().filter((x) => x.id !== id);
  write(CUSTOM_KEY, list);
  return list;
}

export const exportCustom = (): CustomYtLive[] => getCustom();
export function restoreCustom(raw: unknown): void {
  if (!Array.isArray(raw)) return;
  const have = new Set(getCustom().map((x) => x.target.id));
  const merged = [...getCustom()];
  for (const r of raw as any[]) {
    const ok =
      r && typeof r.name === 'string' && r.target &&
      ((r.target.kind === 'channel' && CHANNEL_ID.test(r.target.id)) || (r.target.kind === 'video' && VIDEO_ID.test(r.target.id)));
    if (ok && !have.has(r.target.id)) {
      have.add(r.target.id);
      merged.push({ id: `c_${r.target.id}`, name: r.name.slice(0, 80), target: { kind: r.target.kind, id: r.target.id } });
    }
  }
  write(CUSTOM_KEY, merged.slice(0, 100));
}

// ---------- Appels à l'API YouTube (clé de l'utilisateur) ----------
export class YtLiveError extends Error {}

async function api(path: string, params: Record<string, string>, key = ''): Promise<any> {
  try {
    // La réserve de clés bascule automatiquement si celle-ci a atteint son quota.
    return await youtubeApi(path, params, key);
  } catch (err) {
    if (!(err instanceof YoutubeApiError)) throw err;
    if (err.kind === 'quota' || err.kind === 'forbidden') {
      throw new YtLiveError(tr("Quota YouTube du jour atteint, ou clé non autorisée. Réessaie demain ou vérifie ta clé dans les Paramètres."));
    }
    if (err.kind === 'invalid' || err.kind === 'noKey') {
      throw new YtLiveError(tr("Clé YouTube invalide : vérifie-la dans les Paramètres."));
    }
    throw new YtLiveError(err.message);
  }
}

export const NEEDS_KEY = "Pour ouvrir cette chaîne, ajoute ta clé YouTube dans les Paramètres (gratuite, la même que pour la recherche).";

/** Retrouve l'identifiant (UC…) d'une chaîne à partir de son @nom, avec vérification du nom. Résultat gardé 60 jours. */
export async function resolveHandle(handle: string, key = '', match: string[] = []): Promise<{ id: string; title: string }> {
  const cache = read<Record<string, { id: string; title: string; t: number }>>(CACHE_KEY, {});
  const hit = cache[handle.toLowerCase()];
  if (hit && Date.now() - hit.t < CACHE_TTL && CHANNEL_ID.test(hit.id)) return { id: hit.id, title: hit.title };

  const data = await api('channels', { part: 'snippet', forHandle: handle }, key);
  const item = data?.items?.[0];
  const id = item?.id;
  const title = typeof item?.snippet?.title === 'string' ? item.snippet.title : '';
  if (!id || !CHANNEL_ID.test(id)) throw new YtLiveError(tr("Chaîne introuvable sur YouTube."));
  if (match.length && !match.some((m) => title.toLowerCase().includes(m.toLowerCase()))) {
    throw new YtLiveError(tr("Chaîne non reconnue (YouTube a renvoyé « {title} »). Ajoute-la plutôt avec son lien.", { title: title.slice(0, 40) }));
  }
  cache[handle.toLowerCase()] = { id, title, t: Date.now() };
  write(CACHE_KEY, cache);
  return { id, title };
}

/** Transforme un lien collé en direct enregistrable. Avec une clé, un lien de vidéo devient un lien de chaîne (durable). */
export async function describeTarget(t: YtTarget, key?: string): Promise<{ name: string; target: { kind: 'channel' | 'video'; id: string }; permanent: boolean }> {
  if (t.kind === 'channel') {
    if (!hasYoutubeKey(key)) return { name: 'Chaîne YouTube', target: t, permanent: true };
    const d = await api('channels', { part: 'snippet', id: t.id }, key);
    const title = d?.items?.[0]?.snippet?.title;
    if (!title) throw new YtLiveError(tr("Chaîne introuvable sur YouTube."));
    return { name: String(title), target: t, permanent: true };
  }
  if (t.kind === 'handle') {
    if (!hasYoutubeKey(key)) throw new YtLiveError(tr(NEEDS_KEY));
    const r = await resolveHandle(t.handle, key);
    return { name: r.title, target: { kind: 'channel', id: r.id }, permanent: true };
  }
  if (!hasYoutubeKey(key)) return { name: 'Direct YouTube', target: t, permanent: false };
  const d = await api('videos', { part: 'snippet', id: t.id }, key);
  const sn = d?.items?.[0]?.snippet;
  if (!sn) throw new YtLiveError(tr("Vidéo introuvable ou privée."));
  if (typeof sn.channelId === 'string' && CHANNEL_ID.test(sn.channelId) && sn.liveBroadcastContent === 'live') {
    return { name: String(sn.channelTitle || sn.title), target: { kind: 'channel', id: sn.channelId }, permanent: true };
  }
  return { name: String(sn.title || 'Direct YouTube').slice(0, 80), target: t, permanent: false };
}
