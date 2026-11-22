/**
 * Gestionnaire et convertisseur de sous-titres pour SF Musique 3.0
 * Prise en charge des fichiers .srt et .vtt, décalage temporel et synchronisation.
 */

export interface SubtitleCue {
  id?: string;
  start: number; // en secondes
  end: number;   // en secondes
  text: string;
}

/**
 * Convertit un timestamp SRT "00:01:23,456" ou VTT "00:01:23.456" en secondes.
 */
export function parseTimestamp(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    const hours = parseFloat(parts[0]) || 0;
    const mins = parseFloat(parts[1]) || 0;
    const secs = parseFloat(parts[2]) || 0;
    return hours * 3600 + mins * 60 + secs;
  }
  if (parts.length === 2) {
    const mins = parseFloat(parts[0]) || 0;
    const secs = parseFloat(parts[1]) || 0;
    return mins * 60 + secs;
  }
  return parseFloat(clean) || 0;
}

/**
 * Formate un nombre de secondes en timestamp VTT "HH:MM:SS.mmm".
 */
export function formatVttTimestamp(secs: number): string {
  const s = Math.max(0, secs);
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const remainSecs = s % 60;
  const hStr = String(hours).padStart(2, '0');
  const mStr = String(mins).padStart(2, '0');
  const sStr = remainSecs.toFixed(3).padStart(6, '0');
  return `${hStr}:${mStr}:${sStr}`;
}

/**
 * Convertit un contenu SRT brut en WebVTT standard compatible avec la balise <track>.
 * Applique optionnellement un décalage (en secondes).
 */
export function convertSrtToVtt(srtText: string, offsetSecs: number = 0): string {
  if (!srtText || typeof srtText !== 'string') {
    return 'WEBVTT\n\n';
  }

  // Si c'est déjà du VTT sans décalage, on le nettoie simplement
  const isAlreadyVtt = srtText.trim().startsWith('WEBVTT');

  // Normalise les retours à la ligne
  const lines = srtText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const cues: string[] = [];
  let i = 0;

  // Saute le header WEBVTT si déjà présent
  if (isAlreadyVtt) {
    while (i < lines.length && !lines[i].includes('-->')) {
      i++;
    }
  }

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    // Si c'est un index numérique SRT, on regarde la ligne suivante
    if (/^\d+$/.test(line) && i + 1 < lines.length && lines[i + 1].includes('-->')) {
      i++;
    }

    const timeLine = lines[i]?.trim();
    if (timeLine && timeLine.includes('-->')) {
      const [startRaw, endRaw] = timeLine.split('-->');
      if (startRaw && endRaw) {
        const startSecs = Math.max(0, parseTimestamp(startRaw) + offsetSecs);
        const endSecs = Math.max(startSecs + 0.1, parseTimestamp(endRaw) + offsetSecs);

        const textLines: string[] = [];
        i++;
        while (i < lines.length && lines[i].trim() !== '') {
          textLines.push(lines[i].trim());
          i++;
        }

        const vttCue = `${formatVttTimestamp(startSecs)} --> ${formatVttTimestamp(endSecs)}\n${textLines.join('\n')}`;
        cues.push(vttCue);
      }
    }
    i++;
  }

  return `WEBVTT\n\n${cues.join('\n\n')}\n`;
}

/**
 * Crée une URL d'objet Blob à partir d'un contenu WebVTT pour l'élément <track>.
 */
export function createVttBlobUrl(vttContent: string): string {
  const blob = new Blob([vttContent], { type: 'text/vtt;charset=utf-8' });
  return URL.createObjectURL(blob);
}
