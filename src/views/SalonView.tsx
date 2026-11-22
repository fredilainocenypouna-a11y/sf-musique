import React, { useState, useEffect } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { ActiveView } from '../types';
import { useLang, t } from '../i18n';
import {
  Home,
  Music,
  Radio,
  Tv,
  Film,
  Podcast,
  Disc3,
  X,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Volume2,
  Gamepad,
} from 'lucide-react';

interface SalonViewProps {
  onClose: () => void;
  onNavigate: (view: ActiveView) => void;
}

export const SalonView: React.FC<SalonViewProps> = ({ onClose, onNavigate }) => {
  const lang = useLang();
  const { currentTrack, isPlaying, togglePlay, nextTrack, prevTrack, volume, setVolume } = usePlayer();
  const [focusedIndex, setFocusedIndex] = useState(0);

  const tiles: { id: ActiveView; label: string; icon: any; color: string; desc: string }[] = [
    { id: 'home', label: 'Accueil', icon: Home, color: 'from-blue-600 to-indigo-800', desc: 'Reprendre la lecture et voir le défilé' },
    { id: 'library', label: 'Musique', icon: Music, color: 'from-cyan-600 to-blue-800', desc: 'Bibliothèque locale et albums' },
    { id: 'videos', label: 'Vidéos & Séries', icon: Film, color: 'from-violet-600 to-purple-900', desc: 'Saisons, épisodes et films' },
    { id: 'radio', label: 'Radios', icon: Radio, color: 'from-emerald-600 to-teal-900', desc: 'Stations directes du monde entier' },
    { id: 'tv', label: 'Télévision', icon: Tv, color: 'from-amber-600 to-orange-800', desc: 'Chaînes IP et directs officiels' },
    { id: 'podcasts', label: 'Podcasts', icon: Podcast, color: 'from-rose-600 to-pink-900', desc: 'Épisodes et abonnements libres' },
  ];

  // Navigation complète au clavier et manette (Gamepad API)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev + 1) % tiles.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev - 1 + tiles.length) % tiles.length);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev + 3) % tiles.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev - 3 + tiles.length) % tiles.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const selected = tiles[focusedIndex];
        if (selected) onNavigate(selected.id);
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusedIndex, tiles, onClose, onNavigate, togglePlay]);

  // Écoute de la manette (Gamepad API)
  useEffect(() => {
    let animId: number;
    let lastButtonPress = 0;

    const pollGamepad = () => {
      const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
      const gp = gamepads[0];
      if (gp && Date.now() - lastButtonPress > 250) {
        // Bouton A (Croix / 0) = Valider
        if (gp.buttons[0]?.pressed) {
          lastButtonPress = Date.now();
          const selected = tiles[focusedIndex];
          if (selected) onNavigate(selected.id);
        }
        // Bouton B (Rond / 1) = Quitter
        if (gp.buttons[1]?.pressed) {
          lastButtonPress = Date.now();
          onClose();
        }
        // Bouton X (Carré / 2) = Play / Pause
        if (gp.buttons[2]?.pressed) {
          lastButtonPress = Date.now();
          togglePlay();
        }
        // D-Pad navigation
        if (gp.buttons[14]?.pressed || gp.axes[0] < -0.5) { // Gauche
          lastButtonPress = Date.now();
          setFocusedIndex((p) => (p - 1 + tiles.length) % tiles.length);
        } else if (gp.buttons[15]?.pressed || gp.axes[0] > 0.5) { // Droite
          lastButtonPress = Date.now();
          setFocusedIndex((p) => (p + 1) % tiles.length);
        } else if (gp.buttons[12]?.pressed || gp.axes[1] < -0.5) { // Haut
          lastButtonPress = Date.now();
          setFocusedIndex((p) => (p - 3 + tiles.length) % tiles.length);
        } else if (gp.buttons[13]?.pressed || gp.axes[1] > 0.5) { // Bas
          lastButtonPress = Date.now();
          setFocusedIndex((p) => (p + 3) % tiles.length);
        }
      }
      animId = requestAnimationFrame(pollGamepad);
    };

    animId = requestAnimationFrame(pollGamepad);
    return () => cancelAnimationFrame(animId);
  }, [focusedIndex, tiles, onClose, onNavigate, togglePlay]);

  return (
    <div className="fixed inset-0 z-50 bg-sf-bg text-white flex flex-col justify-between p-10 select-none animate-in fade-in duration-300">
      {/* En-tête Mode Salon */}
      <div className="flex items-center justify-between border-b border-white/10 pb-6">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-sf-accent flex items-center justify-center shadow-lg shadow-sf-accent/30">
            <Tv className="w-7 h-7 text-white" />
          </div>
          <div>
            <h1 className="text-3xl font-extrabold text-white tracking-tight">
              {t("Mode Salon")}
            </h1>
            <p className="text-sm text-slate-400 mt-0.5 flex items-center gap-2">
              <Gamepad className="w-4 h-4 text-sf-accent-2" />
              {t("Naviguez aux flèches du clavier ou à la manette")}
            </p>
          </div>
        </div>

        <button
          onClick={onClose}
          className="px-5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-sm flex items-center gap-2 transition-colors border border-white/10"
          title={t("Quitter le mode salon (Échap)")}
        >
          <X className="w-5 h-5" />
          {t("Quitter")}
        </button>
      </div>

      {/* Grille de grosses tuiles TV (10-foot UI) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 my-auto max-w-6xl w-full mx-auto">
        {tiles.map((tile, idx) => {
          const Icon = tile.icon;
          const isFocused = idx === focusedIndex;
          return (
            <div
              key={tile.id}
              onClick={() => onNavigate(tile.id)}
              onMouseEnter={() => setFocusedIndex(idx)}
              className={`p-8 rounded-3xl bg-gradient-to-br ${tile.color} cursor-pointer transition-all duration-200 transform ${
                isFocused
                  ? 'scale-105 ring-4 ring-sf-accent-2 shadow-2xl shadow-sf-accent-2/40'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              <Icon className="w-12 h-12 text-white mb-4 drop-shadow-md" />
              <h2 className="text-2xl font-bold text-white mb-1">
                {t(tile.label)}
              </h2>
              <p className="text-sm text-white/80 font-medium">
                {t(tile.desc)}
              </p>
            </div>
          );
        })}
      </div>

      {/* Barre de lecture grand format en bas de l'écran salon */}
      <div className="bg-white/5 border border-white/10 rounded-3xl p-6 flex items-center justify-between backdrop-blur-xl">
        <div className="flex items-center gap-5 min-w-0">
          <div className="w-16 h-16 rounded-2xl bg-slate-800 overflow-hidden shrink-0 border border-white/10 shadow-lg flex items-center justify-center">
            {currentTrack?.thumbnail ? (
              <img src={currentTrack.thumbnail} alt="" className="w-full h-full object-cover" />
            ) : (
              <Disc3 className="w-8 h-8 text-slate-500" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-xl font-bold text-white truncate">
              {currentTrack?.title || t("Rien en cours de lecture")}
            </h3>
            <p className="text-base text-slate-400 truncate">
              {currentTrack?.artist || 'SF Musique 3.0'}
            </p>
          </div>
        </div>

        {/* Contrôles média géants */}
        <div className="flex items-center gap-6">
          <button onClick={prevTrack} className="p-3 text-white/80 hover:text-white" aria-label={t("Titre précédent")}>
            <SkipBack className="w-7 h-7" />
          </button>
          <button
            onClick={togglePlay}
            className="p-4 rounded-full bg-white text-slate-900 hover:scale-105 shadow-xl transition-transform"
            aria-label={isPlaying ? t("Pause") : t("Lecture")}
          >
            {isPlaying ? <Pause className="w-7 h-7 fill-current" /> : <Play className="w-7 h-7 fill-current ml-0.5" />}
          </button>
          <button onClick={nextTrack} className="p-3 text-white/80 hover:text-white" aria-label={t("Titre suivant")}>
            <SkipForward className="w-7 h-7" />
          </button>
        </div>
      </div>
    </div>
  );
};
