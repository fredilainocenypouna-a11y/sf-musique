export interface LyricLine {
  time: number; // in seconds
  text: string;
  translation?: string;
  romanization?: string;
}

/**
 * Parses standard LRC lyrics format:
 * [mm:ss.xx] Lyric text
 * [mm:ss.xxx] Lyric text
 * Supports multi-timestamp lines: [00:12.00][00:24.00] Repeated text
 * Supports [tr: ...] translation and [ro: ...] romanization tags
 */
export function parseLRC(rawLrc: string): LyricLine[] {
  if (!rawLrc || typeof rawLrc !== 'string') return [];

  const lines = rawLrc.split(/\r?\n/);
  const result: LyricLine[] = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Check if line contains timestamp(s)
    const matches = Array.from(trimmed.matchAll(timeRegex));
    if (matches.length > 0) {
      // Extract text after the last timestamp
      const text = trimmed.replace(timeRegex, '').trim();

      for (const match of matches) {
        const minutes = parseInt(match[1], 10);
        const seconds = parseInt(match[2], 10);
        const fractions = match[3] ? parseFloat(`0.${match[3]}`) : 0;
        const totalSeconds = minutes * 60 + seconds + fractions;

        result.push({
          time: Math.round(totalSeconds * 100) / 100,
          text: text || '♪',
        });
      }
    }
  }

  // Sort chronologically
  result.sort((a, b) => a.time - b.time);
  return result;
}

/**
 * Finds the active lyric index based on current playback time (with optional offset calibration)
 */
export function getActiveLyricIndex(lyrics: LyricLine[], currentTime: number, offsetSeconds = 0): number {
  if (!lyrics || lyrics.length === 0) return -1;
  const calibratedTime = currentTime + offsetSeconds;

  let activeIndex = -1;
  for (let i = 0; i < lyrics.length; i++) {
    if (lyrics[i].time <= calibratedTime) {
      activeIndex = i;
    } else {
      break;
    }
  }

  return activeIndex;
}

/**
 * Serializes lyric lines back into LRC format for export or editing
 */
export function formatToLRC(lyrics: LyricLine[]): string {
  if (!lyrics || lyrics.length === 0) return '';
  return lyrics
    .map((line) => {
      const mins = Math.floor(line.time / 60);
      const secs = line.time % 60;
      const formattedMins = String(mins).padStart(2, '0');
      const formattedSecs = secs.toFixed(2).padStart(5, '0');
      return `[${formattedMins}:${formattedSecs}] ${line.text}`;
    })
    .join('\n');
}

/**
 * Parses YouTube video ID from various URL formats
 */
export function extractYouTubeId(urlOrId: string): string | null {
  if (!urlOrId || typeof urlOrId !== 'string') return null;
  const clean = urlOrId.trim();

  // If already an 11-char ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) {
    return clean;
  }

  // Common YouTube URL regexes
  const regexes = [
    /(?:youtu\.be\/|v\/|u\/\w\/|embed\/|shorts\/|watch\?v=)([\w-]{11})/,
    /[?&]v=([\w-]{11})/,
    /^https?:\/\/(?:www\.|music\.)?youtube\.com\/watch\?.*v=([\w-]{11})/,
  ];

  for (const regex of regexes) {
    const match = clean.match(regex);
    if (match && match[1] && match[1].length === 11) {
      return match[1];
    }
  }

  return null;
}

/**
 * Format duration in seconds to mm:ss or hh:mm:ss, handling live streams
 */
export function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return '0:00';
  if (seconds >= 86400) return 'En direct';
  const totalSeconds = Math.floor(seconds);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
