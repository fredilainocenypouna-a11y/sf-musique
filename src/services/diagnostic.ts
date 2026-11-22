/**
 * Module Rapport de diagnostic (Module N) pour SF Musique 3.0
 * Génère un état de santé complet de l'application SANS AUCUNE CLÉ PRIVÉE.
 */

import { AppSettings } from '../types';
import { builtinYoutubeKeyCount } from './youtubeKeys';

export interface DiagnosticData {
  version: string;
  generatedAt: string;
  osInfo: string;
  browser: string;
  screenResolution: string;
  storageQuotaEstimate?: string;
  settingsSnapshot: {
    themeMode: string;
    audioQuality: string;
    autoFallbackOnError: boolean;
    onlineLyrics: boolean;
    hasYoutubeKey: boolean; // boolean seulement ! Aucune valeur de clé
    hasJamendoKey: boolean;
    remoteEnabled: boolean;
  };
  recentLogs: string[];
}

// Journal d'erreurs local (sans envoi)
const localErrorLogs: string[] = [];
const MAX_LOGS = 20;

export function recordLocalError(msg: string): void {
  const entry = `[${new Date().toISOString()}] ${msg}`;
  localErrorLogs.unshift(entry);
  if (localErrorLogs.length > MAX_LOGS) {
    localErrorLogs.pop();
  }
}

export function getLocalErrorLogs(): string[] {
  return [...localErrorLogs];
}

/**
 * Prépare le rapport de diagnostic textuel lisible.
 * Règle stricte du cahier des charges : les clés API privées ne vont JAMAIS dans le rapport !
 */
export async function generateDiagnosticReport(settings: AppSettings): Promise<string> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Inconnu';
  const screen = typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'Inconnu';

  let storageInfo = 'Non disponible';
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      const usageMb = ((est.usage || 0) / (1024 * 1024)).toFixed(1);
      const quotaMb = ((est.quota || 0) / (1024 * 1024)).toFixed(1);
      storageInfo = `Utilisé : ${usageMb} Mo / Quota disponible : ${quotaMb} Mo`;
    }
  } catch {
    // ignore
  }

  const lines = [
    '==================================================',
    '       SF MUSIQUE 3.0 — RAPPORT DE DIAGNOSTIC      ',
    '==================================================',
    `Date de génération : ${new Date().toLocaleString()}`,
    `Version : 3.0.0`,
    `Plateforme : ${ua}`,
    `Résolution d'affichage : ${screen}`,
    `Stockage local : ${storageInfo}`,
    '',
    '--- Réglages applicatifs (clés masquées) ---',
    `Thème : ${settings.themeMode}`,
    `Qualité audio : ${settings.audioQuality}`,
    `Recherche automatique paroles en ligne : ${settings.onlineLyrics ? 'Oui' : 'Non'}`,
    `Repli automatique sur erreur : ${settings.autoFallbackOnError ? 'Oui' : 'Non'}`,
    `Clé personnelle YouTube configurée : ${settings.youtubeApiKey?.trim() ? 'Oui (configurée)' : 'Non (mode libre)'}`,
    `Clés YouTube intégrées à l'application : ${builtinYoutubeKeyCount()}`,
    `Clé personnelle Jamendo configurée : ${settings.jamendoClientId?.trim() ? 'Oui (configurée)' : 'Non (défaut)'}`,
    `Télécommande active : ${settings.remoteEnabled ? 'Oui' : 'Non'}`,
    '',
    '--- Erreurs et événements récents (journal local) ---',
    localErrorLogs.length > 0 ? localErrorLogs.join('\n') : 'Aucune erreur récente enregistrée. Système nominal.',
    '',
    '==================================================',
    'Rapport généré localement. Aucune donnée n’est transmise.',
    'Vous pouvez copier ou partager ce texte pour obtenir de l’aide.',
    '==================================================',
  ];

  return lines.join('\n');
}
