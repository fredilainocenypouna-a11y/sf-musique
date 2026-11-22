/**
 * Module Réveil musical (Module L) pour SF Musique 3.0
 * Configuration de réveils avec heure, jours, source (playlist ou radio),
 * montée progressive du volume sonore.
 */

import { AlarmItem } from '../types';

const ALARMS_KEY = 'sf_alarms_v3';

export function getAlarms(): AlarmItem[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(ALARMS_KEY) : null;
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

export function saveAlarms(alarms: AlarmItem[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ALARMS_KEY, JSON.stringify(alarms));
    }
  } catch {
    // ignore
  }
}

/**
 * Vérifie si une alarme doit sonner à une date/heure donnée.
 */
export function shouldAlarmTrigger(alarm: AlarmItem, date: Date = new Date()): boolean {
  if (!alarm.enabled) return false;

  const currentDay = date.getDay(); // 0 = Dimanche, 1 = Lundi, ...
  if (alarm.days.length > 0 && !alarm.days.includes(currentDay)) {
    return false;
  }

  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const currentTime = `${hours}:${minutes}`;

  return alarm.time === currentTime;
}

/**
 * Calcule les étapes de montée en volume progressive pour le réveil (fade-in).
 */
export function calculateFadeInVolume(elapsedSeconds: number, totalDurationSeconds: number, targetVolume: number): number {
  if (totalDurationSeconds <= 0) return targetVolume;
  const progress = Math.min(1, Math.max(0, elapsedSeconds / totalDurationSeconds));
  return Math.round(progress * targetVolume * 100) / 100;
}
