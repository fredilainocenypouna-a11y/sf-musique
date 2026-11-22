import React, { useState, useEffect } from 'react';
import {
  pairDevice,
  verifyDeviceToken,
  sendRemoteCommand,
  RemoteStatePayload,
} from '../services/remoteControl';
import { useLang, t } from '../i18n';
import {
  Smartphone,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Volume2,
  VolumeX,
  Tv,
  Disc3,
  Lock,
  ArrowRight,
  Radio,
} from 'lucide-react';

export const RemoteView: React.FC = () => {
  const lang = useLang();
  const [pin, setPin] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playerState, setPlayerState] = useState<RemoteStatePayload>({
    isPlaying: false,
    title: t("En attente de connexion"),
    artist: 'SF Musique 3.0',
    volume: 0.8,
    isMuted: false,
    currentTime: 0,
    duration: 0,
    source: 'local',
    activeView: 'home',
  });

  // Restaurer le jeton stocké sur le téléphone
  useEffect(() => {
    try {
      const savedToken = localStorage.getItem('sf_remote_token_v3');
      if (savedToken && verifyDeviceToken(savedToken)) {
        setToken(savedToken);
      }
    } catch {
      // ignore
    }
  }, []);

  // Écoute de l'état du lecteur
  useEffect(() => {
    if (!token) return;

    let channel: BroadcastChannel | null = null;
    try {
      if ('BroadcastChannel' in window) {
        channel = new BroadcastChannel('sf_remote_state_channel_v3');
        channel.onmessage = (e) => {
          if (e.data) setPlayerState(e.data);
        };
      }
    } catch {
      // ignore
    }

    // Polling de secours localStorage
    const interval = setInterval(() => {
      try {
        const raw = localStorage.getItem('sf_remote_current_state');
        if (raw) setPlayerState(JSON.parse(raw));
      } catch {
        // ignore
      }
    }, 1000);

    return () => {
      channel?.close();
      clearInterval(interval);
    };
  }, [token]);

  const handlePair = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = pairDevice('Téléphone Mobile', pin);
    if (res.success && res.token) {
      setToken(res.token);
      try {
        localStorage.setItem('sf_remote_token_v3', res.token);
      } catch {
        // ignore
      }
    } else {
      setError(res.error || t("Code PIN invalide ou télécommande inactive."));
    }
  };

  const handleCommand = (action: any, payload?: any) => {
    if (!token) return;
    sendRemoteCommand({ action, payload, token });
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-sf-bg text-white flex flex-col items-center justify-center p-6 select-none">
        <div className="max-w-sm w-full bg-sf-sunken border border-sf-border rounded-3xl p-8 text-center shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-sf-accent/20 text-sf-accent-2 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-white mb-1">
            {t("Jumelage Télécommande")}
          </h2>
          <p className="text-xs text-slate-400 mb-6 leading-relaxed">
            {t("Entrez le code PIN à 4 chiffres affiché sur votre ordinateur dans les réglages de SF Musique.")}
          </p>

          <form onSubmit={handlePair} className="space-y-4">
            <input
              type="text"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="0000"
              className="w-full text-center text-3xl font-mono font-bold tracking-widest py-3 rounded-2xl bg-sf-bg border border-sf-border text-white focus:outline-none focus:border-sf-accent"
              autoFocus
            />

            {error && (
              <p className="text-xs text-rose-400 font-medium">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={pin.length < 4}
              className="w-full py-3 rounded-2xl bg-sf-accent hover:bg-sf-accent-deep disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-sf-accent/20"
            >
              <span>{t("Se connecter")}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-sf-bg text-white flex flex-col justify-between p-6 select-none max-w-md mx-auto">
      {/* En-tête statut */}
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-2">
          <Smartphone className="w-5 h-5 text-sf-accent-2" />
          <span className="font-bold text-sm tracking-tight">{t("SF Télécommande")}</span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold uppercase tracking-wider">
          {t("Connecté")}
        </span>
      </div>

      {/* Morceau / Vidéo en cours */}
      <div className="my-auto py-8 text-center space-y-4">
        <div className="w-44 h-44 rounded-3xl bg-slate-800 mx-auto overflow-hidden shadow-2xl border border-white/10 flex items-center justify-center relative">
          {playerState.thumbnail ? (
            <img src={playerState.thumbnail} alt="" className="w-full h-full object-cover" />
          ) : (
            <Disc3 className="w-16 h-16 text-slate-500 animate-spin" style={{ animationDuration: '8s' }} />
          )}
        </div>

        <div>
          <h2 className="text-xl font-extrabold text-white truncate px-4">
            {playerState.title}
          </h2>
          <p className="text-sm text-slate-400 truncate mt-0.5">
            {playerState.artist}
          </p>
        </div>
      </div>

      {/* Contrôles tactiles réactifs */}
      <div className="space-y-6 bg-sf-sunken p-6 rounded-3xl border border-sf-border">
        {/* Curseur de volume */}
        <div className="flex items-center gap-3">
          <button onClick={() => handleCommand('volume', 0)} className="text-slate-400 hover:text-white">
            <VolumeX className="w-5 h-5" />
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={playerState.volume}
            onChange={(e) => handleCommand('volume', parseFloat(e.target.value))}
            className="flex-1 h-2 bg-white/20 rounded-lg appearance-none cursor-pointer accent-sf-accent"
          />
          <Volume2 className="w-5 h-5 text-slate-400" />
        </div>

        {/* Boutons de lecture multimédia */}
        <div className="flex items-center justify-center gap-6">
          <button
            onClick={() => handleCommand('prev')}
            className="p-4 rounded-2xl bg-white/10 text-white hover:bg-white/20 active:scale-95 transition-all"
            aria-label={t("Titre précédent")}
          >
            <SkipBack className="w-6 h-6" />
          </button>

          <button
            onClick={() => handleCommand('toggle')}
            className="p-6 rounded-full bg-white text-slate-900 hover:scale-105 active:scale-95 shadow-xl transition-all"
            aria-label={playerState.isPlaying ? t("Pause") : t("Lecture")}
          >
            {playerState.isPlaying ? (
              <Pause className="w-8 h-8 fill-current" />
            ) : (
              <Play className="w-8 h-8 fill-current ml-1" />
            )}
          </button>

          <button
            onClick={() => handleCommand('next')}
            className="p-4 rounded-2xl bg-white/10 text-white hover:bg-white/20 active:scale-95 transition-all"
            aria-label={t("Titre suivant")}
          >
            <SkipForward className="w-6 h-6" />
          </button>
        </div>

        {/* Contrôles TV / Directs */}
        <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5 font-semibold">
            <Tv className="w-4 h-4 text-sf-accent-2" />
            {t("Chaîne TV :")}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => handleCommand('channel_prev')}
              className="px-3 py-1.5 rounded-xl bg-white/10 text-white hover:bg-white/20 font-bold"
            >
              {t("Précédente")}
            </button>
            <button
              onClick={() => handleCommand('channel_next')}
              className="px-3 py-1.5 rounded-xl bg-white/10 text-white hover:bg-white/20 font-bold"
            >
              {t("Suivante")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
