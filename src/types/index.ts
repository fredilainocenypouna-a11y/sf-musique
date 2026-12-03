export type AudioSource = 'youtube' | 'jamendo' | 'local' | 'radio' | 'podcast' | 'archive' | 'ccmixter' | 'wikimedia';

export interface LyricLine {
  time: number; // in seconds
  text: string;
  translation?: string;
  romanization?: string;
}

export interface Track {
  id: string; // unique ID e.g. "yt_dQw4w9WgXcQ", "jam_12345", "loc_1"
  title: string;
  artist: string;
  album?: string;
  duration: number; // in seconds
  thumbnail?: string;
  source: AudioSource;
  youtubeId?: string;
  audioUrl?: string; // Direct URL for Jamendo or web streams
  downloadUrl?: string;
  localId?: number; // IndexedDB key for local audio files
  localBlob?: Blob;
  isOfflineAvailable?: boolean;
  lyrics?: LyricLine[];
  rawLyrics?: string;
  lyricsSource?: 'lrclib' | 'user';
  genre?: string;
  year?: string;
  description?: string;
  embeddable?: boolean; // YouTube embedding status
  license?: string;
  sourceUrl?: string;
  archiveId?: string; // Internet Archive : le fichier réel est lu au moment de lire
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  tracks: Track[];
  isSmart?: boolean;
  smartType?: 'favorites' | 'recent' | 'downloads';
  coverImage?: string;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type SubtitleFontSize = 'sm' | 'base' | 'lg' | 'xl' | '2xl';
export type SubtitleFontFamily = 'sans' | 'serif' | 'mono';
export type SubtitleTextAlign = 'center' | 'left';
export type SubtitleHighlightColor = 'indigo' | 'emerald' | 'amber' | 'rose' | 'cyan' | 'monochrome' | 'yellow';

export interface SubtitleSettings {
  fontSize: SubtitleFontSize;
  fontFamily: SubtitleFontFamily;
  textAlign: SubtitleTextAlign;
  syncOffset: number; // in seconds e.g. -0.5s or +0.5s
  highlightColor: SubtitleHighlightColor;
  showTranslation: boolean;
  showRomanization: boolean;
  autoScroll: boolean;
}

export type ThemeMode = 'auto' | 'dark' | 'light';

export interface AppSettings {
  themeMode: ThemeMode;
  youtubeApiKey: string;
  jamendoClientId: string;
  autoFallbackOnError: boolean;
  subtitles: SubtitleSettings;
  audioQuality: 'high' | 'medium' | 'low';
  onlineLyrics?: boolean; // recherche automatique des paroles en ligne (activée par défaut)
  remoteEnabled?: boolean;
  remotePin?: string;
  autoBackupEnabled?: boolean;
  autoBackupIntervalHours?: number;
  salonMode?: boolean;
  settingsVersion?: number; // migration interne
}

export type ActiveView = 'home' | 'search' | 'library' | 'videos' | 'playlists' | 'radio' | 'tv' | 'podcasts' | 'stats' | 'lyrics' | 'settings' | 'remote' | 'downloads';

export interface VideoSubtitle {
  id: string;
  lang: string;
  label: string;
  vttUrl?: string;
  vttContent?: string;
}

export interface VideoItem {
  nativePath?: string; // chemin du fichier sur le disque (application Windows)
  missing?: boolean; // le fichier a disparu ou ne peut plus être ouvert
  id: string;
  title: string;
  type: 'movie' | 'episode' | 'video';
  source: 'local' | 'youtube' | 'internet_archive';
  duration: number; // seconds
  thumbnail?: string;
  filePath?: string;
  fileBlob?: Blob;
  videoUrl?: string;
  youtubeId?: string;
  seriesTitle?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  year?: string;
  genre?: string;
  description?: string;
  license?: string;
  sourceUrl?: string;
  subtitles?: VideoSubtitle[];
  lastPosition?: number; // playback resume position (seconds)
  watched?: boolean;
  completed?: boolean;
  updatedAt?: number;
  addedAt: number;
}

export interface SeriesSeason {
  seasonNumber: number;
  episodes: VideoItem[];
}

export interface SeriesGroup {
  seriesTitle: string;
  thumbnail?: string;
  seasons: SeriesSeason[];
  totalEpisodes: number;
}

export interface RemoteDevice {
  id: string;
  name: string;
  token: string;
  pairedAt: number;
  lastActiveAt: number;
}

export interface AlarmItem {
  id: string;
  label: string;
  time: string; // "HH:MM"
  days: number[]; // 0=Sun, 1=Mon, ..., 6=Sat
  enabled: boolean;
  type: 'playlist' | 'radio';
  targetId: string; // playlist id or radio station id
  targetName: string;
  fadeInDurationSeconds: number; // 30s to 300s
}

export interface DuplicateGroup {
  normalizedKey: string;
  title: string;
  artist: string;
  tracks: Track[];
}

