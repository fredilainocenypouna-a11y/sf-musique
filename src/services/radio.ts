import { Track } from '../types';

/** Durée « infinie » : formatTime() l'affiche comme « En direct ». */
export const LIVE_DURATION = 86400 * 365;

// Serveurs publics de Radio Browser (annuaire libre de radios)
const NODES = ['https://de1.api.radio-browser.info', 'https://nl1.api.radio-browser.info'];

export interface RadioQuery {
  name?: string;
  countrycode?: string;
  tag?: string;
  limit?: number;
}

async function apiGet(path: string): Promise<any> {
  let lastError: unknown = null;
  for (const base of NODES) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(base + path, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      lastError = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error('Annuaire de radios indisponible');
}

function toTrack(s: any): Track | null {
  const url = String(s.url_resolved || s.url || '').trim();
  const uuid = String(s.stationuuid || '');
  // Les flux HLS (.m3u8) ne sont pas lisibles par le lecteur intégré
  if (!url || !uuid || s.hls === 1 || /\.m3u8(\?|$)/i.test(url)) return null;
  const tags = String(s.tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 3);
  const quality = s.codec ? `${String(s.codec).toUpperCase()}${s.bitrate ? ` ${s.bitrate} kbps` : ''}` : '';
  return {
    id: `radio_${uuid}`,
    title: String(s.name || 'Radio').trim() || 'Radio',
    artist: [s.country, quality].filter(Boolean).join(' · ') || 'Radio en direct',
    album: tags.join(', ') || undefined,
    duration: LIVE_DURATION,
    thumbnail: s.favicon ? String(s.favicon) : undefined,
    source: 'radio',
    audioUrl: url,
    genre: tags[0],
    description: s.homepage ? String(s.homepage) : undefined,
  };
}

export async function searchStations(q: RadioQuery): Promise<Track[]> {
  const p = new URLSearchParams({
    hidebroken: 'true',
    hls: '0',
    order: 'clickcount',
    reverse: 'true',
    limit: String(q.limit || 60),
  });
  if (q.name?.trim()) p.set('name', q.name.trim());
  if (q.countrycode) p.set('countrycode', q.countrycode);
  if (q.tag) p.set('tag', q.tag);
  const data = await apiGet(`/json/stations/search?${p.toString()}`);
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const s of Array.isArray(data) ? data : []) {
    const t = toTrack(s);
    if (!t) continue;
    const key = `${t.title.toLowerCase()}|${s.countrycode || ''}`;
    if (seen.has(key)) continue; // doublons de la même station
    seen.add(key);
    out.push(t);
  }
  return out;
}

/** Signale une écoute à l'annuaire (les stations populaires remontent dans les résultats). */
export function countStationClick(trackId: string): void {
  if (!trackId.startsWith('radio_')) return;
  const uuid = trackId.slice('radio_'.length);
  fetch(`${NODES[0]}/json/url/${encodeURIComponent(uuid)}`).catch(() => {});
}

export const RADIO_COUNTRIES: { code: string; label: string }[] = [
  { code: '', label: 'Tous les pays' },
  { code: 'CG', label: 'Congo' },
  { code: 'CD', label: 'RD Congo' },
  { code: 'CM', label: 'Cameroun' },
  { code: 'GA', label: 'Gabon' },
  { code: 'CI', label: "Côte d'Ivoire" },
  { code: 'SN', label: 'Sénégal' },
  { code: 'ML', label: 'Mali' },
  { code: 'BJ', label: 'Bénin' },
  { code: 'TG', label: 'Togo' },
  { code: 'BF', label: 'Burkina Faso' },
  { code: 'GN', label: 'Guinée' },
  { code: 'AO', label: 'Angola' },
  { code: 'NG', label: 'Nigeria' },
  { code: 'GH', label: 'Ghana' },
  { code: 'ZA', label: 'Afrique du Sud' },
  { code: 'MA', label: 'Maroc' },
  { code: 'DZ', label: 'Algérie' },
  { code: 'TN', label: 'Tunisie' },
  { code: 'MG', label: 'Madagascar' },
  { code: 'FR', label: 'France' },
  { code: 'BE', label: 'Belgique' },
  { code: 'CH', label: 'Suisse' },
  { code: 'CA', label: 'Canada' },
  { code: 'US', label: 'États-Unis' },
  { code: 'GB', label: 'Royaume-Uni' },
  { code: 'PT', label: 'Portugal' },
  { code: 'BR', label: 'Brésil' },
];

export const RADIO_TAGS = ['pop', 'rumba', 'afrobeat', 'gospel', 'hip hop', 'jazz', 'reggae', 'rock', 'classical', 'news', 'talk'];
