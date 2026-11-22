// Clés intégrées (facultatif). Si tu les remplis, les utilisateurs n'ont rien à saisir.
// Conseil : restreins ces clés à l'API concernée dans la console Google / Jamendo.
// Attention : le quota gratuit (YouTube : ~100 recherches par jour et par clé) est partagé entre tous les utilisateurs.
//
// Les clés YouTube intégrées se déclarent dans le fichier .env du projet (voir .env.example) :
//   VITE_YOUTUBE_API_KEY_1=...
//   VITE_YOUTUBE_API_KEY_2=...
//   VITE_YOUTUBE_API_KEY_3=...
// Elles sont lues à la construction du paquet. L'application bascule automatiquement de l'une à l'autre
// quand une clé atteint son quota du jour (voir src/services/youtubeKeys.ts).
const env: Record<string, string | undefined> = (() => {
  try {
    return ((import.meta as any).env || {}) as Record<string, string | undefined>;
  } catch {
    return {};
  }
})();

const splitKeys = (value: string | undefined): string[] =>
  String(value || '')
    .split(/[\s,;|]+/)
    .map((k) => k.trim())
    .filter(Boolean);

/** Clés YouTube intégrées à l'application, dans l'ordre de priorité (les doublons sont retirés). */
export const YT_BUILTIN_KEYS: string[] = Array.from(
  new Set(
    [
      env.VITE_YOUTUBE_API_KEY_1,
      env.VITE_YOUTUBE_API_KEY_2,
      env.VITE_YOUTUBE_API_KEY_3,
      env.VITE_YOUTUBE_API_KEYS,
    ].flatMap(splitKeys)
  )
);

export const DEFAULT_KEYS = {
  youtube: '',
  jamendo: '',
};
