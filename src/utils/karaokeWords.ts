/**
 * Surlignage mot par mot du karaoké.
 *
 * Les fichiers LRC ne donnent que le début de chaque ligne. On répartit la
 * durée de la ligne (jusqu'au début de la suivante) proportionnellement à la
 * longueur de chaque mot : le résultat suit naturellement le chant, sans
 * inventer de fausses indications précises.
 */

export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu;

export function splitWords(text: string): string[] {
  if (!text) return [];
  return text.match(WORD) || [];
}

/** Découpe une ligne en mots datés entre `start` et `end`. */
export function wordTimings(text: string, start: number, end: number): TimedWord[] {
  const words = splitWords(text);
  if (words.length === 0) return [];
  const totalChars = words.reduce((sum, w) => sum + w.length, 0) || 1;
  const span = Math.max(0.5, end - start);
  let cursor = start;
  return words.map((word) => {
    const duration = (word.length / totalChars) * span;
    const item = { text: word, start: cursor, end: cursor + duration };
    cursor += duration;
    return item;
  });
}

/** Index du mot en cours (-1 avant le premier mot). */
export function activeWordIndex(words: TimedWord[], time: number): number {
  let index = -1;
  for (let i = 0; i < words.length; i++) {
    if (words[i].start <= time) index = i;
    else break;
  }
  return index;
}
