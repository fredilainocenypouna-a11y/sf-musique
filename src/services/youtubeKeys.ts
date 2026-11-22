import { YT_BUILTIN_KEYS } from '../config';
import { t as tr } from '../i18n';

/**
 * Réserve de clés YouTube.
 *
 * Deux sources, dans cet ordre :
 * 1. les clés saisies par l'utilisateur (une ou plusieurs, séparées par un espace ou une virgule) ;
 * 2. les clés intégrées à l'application (YT_BUILTIN_KEYS, lues dans .env à la construction).
 *
 * Les appels tournent d'une clé à l'autre. Quand une clé atteint son quota du jour, elle est
 * mise de côté jusqu'au prochain minuit heure du Pacifique (moment où YouTube renouvelle le quota)
 * et l'appel suivant utilise la clé suivante. Aucune clé n'est écrite en clair dans le stockage local :
 * seul un condensé sert à retenir les clés épuisées.
 */

const STATE_KEY = 'sf_yt_key_state_v1';
const QUOTA_TZ = 'America/Los_Angeles';
const DEFAULT_PACIFIC_OFFSET_MS = -8 * 3600 * 1000;

export const NO_KEY_MESSAGE = tr(
  "Aucune clé YouTube disponible : ajoute la tienne dans les Paramètres pour lancer une recherche."
);
export const ALL_KEYS_EXHAUSTED_MESSAGE = tr(
  "Quota YouTube du jour atteint sur toutes les clés. Il se renouvelle à minuit, heure du Pacifique (États-Unis). En attendant : colle un lien YouTube, ou utilise Musique libre, Radios ou ta bibliothèque."
);

export interface YoutubeKeySlot {
  key: string;
  id: string;
}

const splitKeys = (value?: string): string[] =>
  String(value || '')
    .split(/[\s,;|]+/)
    .map((k) => k.trim())
    .filter(Boolean);

/** Condensé non réversible (FNV-1a) : identifie une clé sans la stocker. */
function slotId(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** Toutes les clés disponibles pour cet utilisateur, clé personnelle en premier. */
export function youtubeKeyCandidates(userKey?: string): YoutubeKeySlot[] {
  const seen = new Set<string>();
  const out: YoutubeKeySlot[] = [];
  for (const key of [...splitKeys(userKey), ...YT_BUILTIN_KEYS]) {
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, id: slotId(key) });
  }
  return out;
}

/** Vrai dès qu'une clé (personnelle ou intégrée) peut être utilisée. */
export const hasYoutubeKey = (userKey?: string): boolean => youtubeKeyCandidates(userKey).length > 0;

/** Nombre de clés intégrées à l'application (0 si le paquet a été construit sans .env). */
export const builtinYoutubeKeyCount = (): number => YT_BUILTIN_KEYS.length;

// ---------- Mémoire de l'épuisement (quota) ----------

interface KeyState {
  cursor: number;
  exhausted: Record<string, number>; // identifiant -> horodatage de fin d'épuisement
}

const emptyState = (): KeyState => ({ cursor: 0, exhausted: {} });

function readState(): KeyState {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as KeyState;
    if (!parsed || typeof parsed !== 'object') return emptyState();
    return {
      cursor: Number(parsed.cursor) || 0,
      exhausted: parsed.exhausted && typeof parsed.exhausted === 'object' ? parsed.exhausted : {},
    };
  } catch {
    return emptyState();
  }
}

function writeState(state: KeyState): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // stockage indisponible : on continue sans mémoire
  }
}

function pacificOffsetMs(date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: QUOTA_TZ, timeZoneName: 'longOffset' }).formatToParts(date);
    const name = parts.find((p) => p.type === 'timeZoneName')?.value || '';
    const m = name.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    if (!m) return DEFAULT_PACIFIC_OFFSET_MS;
    const sign = m[1] === '-' ? -1 : 1;
    return sign * ((Number(m[2]) || 0) * 3600 + (Number(m[3]) || 0) * 60) * 1000;
  } catch {
    return DEFAULT_PACIFIC_OFFSET_MS;
  }
}

/** Prochain minuit heure du Pacifique (renouvellement du quota YouTube). */
export function nextQuotaReset(): number {
  const now = new Date();
  const offset = pacificOffsetMs(now);
  const pacific = new Date(now.getTime() + offset);
  const midnight = Date.UTC(pacific.getUTCFullYear(), pacific.getUTCMonth(), pacific.getUTCDate() + 1);
  return midnight - offset;
}

export function isKeyExhausted(id: string, now = Date.now()): boolean {
  return Number(readState().exhausted[id] || 0) > now;
}

/** Met une clé de côté jusqu'au prochain renouvellement de quota. */
export function markKeyExhausted(id: string): void {
  const state = readState();
  const now = Date.now();
  for (const k of Object.keys(state.exhausted)) {
    if (!(Number(state.exhausted[k]) > now)) delete state.exhausted[k];
  }
  state.exhausted[id] = nextQuotaReset();
  writeState(state);
}

function advanceCursor(): void {
  const state = readState();
  state.cursor = (state.cursor + 1) % 1_000_000;
  writeState(state);
}

// ---------- Appels à l'API YouTube ----------

export type YoutubeErrorKind = 'quota' | 'invalid' | 'forbidden' | 'notFound' | 'offline' | 'noKey' | 'other';

export class YoutubeApiError extends Error {
  readonly status: number;
  readonly reason: string;
  readonly kind: YoutubeErrorKind;

  constructor(message: string, opts: { status?: number; reason?: string; kind: YoutubeErrorKind }) {
    super(message);
    this.name = 'YoutubeApiError';
    this.status = opts.status ?? 0;
    this.reason = opts.reason ?? '';
    this.kind = opts.kind;
  }

  /** Une autre clé peut réussir là où celle-ci a échoué. */
  get retryable(): boolean {
    return this.kind === 'quota' || this.kind === 'invalid' || this.kind === 'forbidden';
  }
}

const isQuotaReason = (reason: string): boolean =>
  /quota|rateLimit|dailyLimit|usageLimits|limitExceeded/i.test(reason);

const isInvalidKeyReason = (reason: string): boolean => /keyInvalid|invalidKey|API_KEY_INVALID|apiKeyInvalid/i.test(reason);

function errorFromResponse(status: number, reason: string): YoutubeApiError {
  if (status === 429 || isQuotaReason(reason)) {
    return new YoutubeApiError(ALL_KEYS_EXHAUSTED_MESSAGE, { status, reason, kind: 'quota' });
  }
  if (isInvalidKeyReason(reason)) {
    return new YoutubeApiError(
      tr("Clé YouTube invalide : vérifie qu'elle est bien copiée, sans espace."),
      { status, reason, kind: 'invalid' }
    );
  }
  if (status === 404) {
    return new YoutubeApiError(tr('Élément introuvable sur YouTube.'), { status, reason, kind: 'notFound' });
  }
  if (status === 403) {
    return new YoutubeApiError(
      tr("YouTube a refusé la demande (403) : l'API YouTube Data v3 n'est pas activée ou la clé est restreinte."),
      { status, reason, kind: 'forbidden' }
    );
  }
  if (status === 400) {
    return new YoutubeApiError(tr("YouTube a refusé la requête (400) : vérifie la clé dans les Paramètres."), {
      status,
      reason,
      kind: 'invalid',
    });
  }
  return new YoutubeApiError(tr('YouTube a répondu avec une erreur (code {code}).', { code: status }), {
    status,
    reason,
    kind: 'other',
  });
}

async function callOnce(path: string, params: Record<string, string>, key: string): Promise<any> {
  const qs = new URLSearchParams({ ...params, key });
  let res: Response;
  try {
    res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${qs.toString()}`);
  } catch {
    throw new YoutubeApiError(tr('Connexion impossible : vérifie ta connexion Internet.'), { kind: 'offline' });
  }
  if (res.ok) return res.json();

  let reason = '';
  try {
    const j = await res.json();
    reason = j?.error?.errors?.[0]?.reason || j?.error?.status || '';
  } catch {
    // corps illisible : on garde le code HTTP
  }
  throw errorFromResponse(res.status, reason);
}

/**
 * Appelle l'API YouTube Data v3 en essayant les clés à tour de rôle.
 * `userKey` peut contenir plusieurs clés séparées par un espace ou une virgule.
 */
export async function youtubeApi(
  path: string,
  params: Record<string, string>,
  userKey?: string
): Promise<any> {
  const all = youtubeKeyCandidates(userKey);
  if (all.length === 0) throw new YoutubeApiError(NO_KEY_MESSAGE, { kind: 'noKey' });

  const now = Date.now();
  const available = all.filter((slot) => !isKeyExhausted(slot.id, now));
  if (available.length === 0) throw new YoutubeApiError(ALL_KEYS_EXHAUSTED_MESSAGE, { kind: 'quota' });

  const start = readState().cursor % available.length;
  const ordered = [...available.slice(start), ...available.slice(0, start)];

  let lastError: YoutubeApiError | null = null;
  for (const slot of ordered) {
    try {
      const data = await callOnce(path, params, slot.key);
      advanceCursor();
      return data;
    } catch (err) {
      if (!(err instanceof YoutubeApiError)) throw err;
      if (!err.retryable) throw err;
      if (err.kind === 'quota' || err.kind === 'invalid') markKeyExhausted(slot.id);
      lastError = err;
    }
  }
  throw lastError ?? new YoutubeApiError(ALL_KEYS_EXHAUSTED_MESSAGE, { kind: 'quota' });
}
