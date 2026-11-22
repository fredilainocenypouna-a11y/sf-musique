/**
 * Module Télécommande sur téléphone (F) pour SF Musique 3.0
 * Jumelage sécurisé par code temporaire, jetons aléatoires, révocation,
 * communication d'état en temps réel et exécution des commandes.
 */

import { RemoteDevice } from '../types';

export interface RemoteCommand {
  id: string;
  action: 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'volume' | 'seek' | 'channel_next' | 'channel_prev';
  payload?: any;
  token: string;
  timestamp: number;
}

export interface RemoteStatePayload {
  isPlaying: boolean;
  title: string;
  artist: string;
  thumbnail?: string;
  volume: number;
  isMuted: boolean;
  currentTime: number;
  duration: number;
  source: string;
  activeView: string;
}

const SETTINGS_KEY = 'sf_remote_settings_v3';
const DEVICES_KEY = 'sf_remote_devices_v3';
const STATE_CHANNEL = 'sf_remote_state_channel_v3';
const CMD_CHANNEL = 'sf_remote_cmd_channel_v3';

export interface RemoteSettings {
  enabled: boolean;
  pairingPin: string;
  pinExpiresAt: number;
}

/**
 * Génère un code PIN aléatoire à 4 chiffres (ex: "8429").
 */
export function generatePairingPin(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return String(num);
}

/**
 * Génère un jeton sécurisé aléatoire pour un appareil jumelé.
 */
export function generateDeviceToken(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let token = 'sf_dev_';
  for (let i = 0; i < 24; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
}

export function getRemoteSettings(): RemoteSettings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SETTINGS_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      // Si le code PIN a expiré (validité 10 minutes), en générer un nouveau
      if (Date.now() > (parsed.pinExpiresAt || 0)) {
        parsed.pairingPin = generatePairingPin();
        parsed.pinExpiresAt = Date.now() + 10 * 60 * 1000;
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(parsed));
      }
      return parsed;
    }
  } catch {
    // ignore
  }
  return {
    enabled: false,
    pairingPin: generatePairingPin(),
    pinExpiresAt: Date.now() + 10 * 60 * 1000,
  };
}

export function saveRemoteSettings(settings: Partial<RemoteSettings>): RemoteSettings {
  const current = getRemoteSettings();
  const updated: RemoteSettings = {
    ...current,
    ...settings,
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(updated));
    }
  } catch {
    // ignore
  }
  return updated;
}

export function getPairedDevices(): RemoteDevice[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(DEVICES_KEY) : null;
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

export function savePairedDevices(devices: RemoteDevice[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DEVICES_KEY, JSON.stringify(devices));
    }
  } catch {
    // ignore
  }
}

/**
 * Valide le jumelage d'un appareil avec le PIN fourni.
 * Retourne le jeton d'accès si validé, null sinon.
 */
export function pairDevice(deviceName: string, enteredPin: string): { success: boolean; token?: string; error?: string } {
  const settings = getRemoteSettings();
  if (!settings.enabled) {
    return { success: false, error: 'La télécommande est actuellement désactivée dans SF Musique.' };
  }

  if (Date.now() > settings.pinExpiresAt) {
    return { success: false, error: 'Le code de jumelage a expiré. Veuillez consulter le nouveau code affiché sur l’ordinateur.' };
  }

  if (enteredPin.trim() !== settings.pairingPin.trim()) {
    return { success: false, error: 'Code de jumelage incorrect.' };
  }

  const token = generateDeviceToken();
  const devices = getPairedDevices();
  devices.push({
    id: `dev_${Date.now()}`,
    name: deviceName.trim() || 'Appareil mobile',
    token,
    pairedAt: Date.now(),
    lastActiveAt: Date.now(),
  });
  savePairedDevices(devices);

  return { success: true, token };
}

/**
 * Vérifie si un jeton correspond à un appareil autorisé.
 */
export function verifyDeviceToken(token: string): boolean {
  const settings = getRemoteSettings();
  if (!settings.enabled || !token) return false;

  const devices = getPairedDevices();
  const dev = devices.find((d) => d.token === token);
  if (dev) {
    dev.lastActiveAt = Date.now();
    savePairedDevices(devices);
    return true;
  }
  return false;
}

/**
 * Révoque un appareil jumelé.
 */
export function revokeDevice(deviceIdOrToken: string): void {
  const devices = getPairedDevices().filter(
    (d) => d.id !== deviceIdOrToken && d.token !== deviceIdOrToken
  );
  savePairedDevices(devices);
}

/**
 * Diffusion de l'état du lecteur vers les télécommandes.
 */
export function broadcastPlayerState(state: RemoteStatePayload): void {
  try {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channel = new BroadcastChannel(STATE_CHANNEL);
      channel.postMessage(state);
      channel.close();
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('sf_remote_current_state', JSON.stringify({ ...state, _ts: Date.now() }));
    }
  } catch {
    // ignore
  }
}

/**
 * Envoie une commande depuis la télécommande vers le lecteur principal.
 */
export function sendRemoteCommand(cmd: Omit<RemoteCommand, 'id' | 'timestamp'>): boolean {
  if (!verifyDeviceToken(cmd.token)) {
    return false;
  }

  const fullCmd: RemoteCommand = {
    ...cmd,
    id: `cmd_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: Date.now(),
  };

  try {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channel = new BroadcastChannel(CMD_CHANNEL);
      channel.postMessage(fullCmd);
      channel.close();
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('sf_remote_last_cmd', JSON.stringify(fullCmd));
    }
    return true;
  } catch {
    return false;
  }
}
