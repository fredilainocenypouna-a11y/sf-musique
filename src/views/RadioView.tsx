import { t as tr } from '../i18n';
import React, { useEffect, useRef, useState } from 'react';
import { Radio, Search, Heart, Plus, Play, Loader2, WifiOff } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { Track } from '../types';
import { searchStations, RADIO_COUNTRIES, RADIO_TAGS } from '../services/radio';
import { MediaImage } from '../components/MediaImage';

export const RadioView: React.FC = () => {
  const { playTrack, addToQueue, toggleFavorite, isFavorite, favorites, currentTrack, isPlaying } = usePlayer();
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState('CG');
  const [tag, setTag] = useState('');
  const [stations, setStations] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const requestId = useRef(0);

  // Recherche avec un petit délai pendant la frappe
  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    const timer = setTimeout(async () => {
      try {
        const list = await searchStations({ name: query, countrycode: country, tag });
        if (id === requestId.current) setStations(list);
      } catch {
        if (id === requestId.current) {
          setStations([]);
          setError(tr("Impossible de joindre l'annuaire de radios. Vérifie ta connexion Internet."));
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [query, country, tag, retry]);

  const favoriteStations = favorites.filter((t) => t.source === 'radio');

  const Row: React.FC<{ track: Track; list: Track[]; idx: number }> = ({ track, list, idx }) => {
    const fav = isFavorite(track);
    const active = currentTrack?.id === track.id;
    return (
      <div
        className={`group flex items-center justify-between gap-3 p-3 rounded-xl border transition-all shadow-xs bg-white dark:bg-sf-surface hover:bg-blue-50/30 dark:hover:bg-sf-raised hover:border-sf-accent/40 ${
          active ? 'border-sf-accent-2' : 'border-slate-200/80 dark:border-sf-border'
        }`}
      >
        <button
          onClick={() => playTrack(track, list, idx)}
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
          aria-label={tr("Écouter {title}", { title: track.title })}
        >
          <MediaImage src={track.thumbnail} alt={track.title} iconSize="sm" className="w-11 h-11 rounded-lg object-cover shrink-0 bg-white" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold truncate text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2">
              {track.title}
            </span>
            <span className="block text-xs text-slate-400 truncate">
              {track.artist}
              {track.album ? ` · ${track.album}` : ''}
            </span>
          </span>
          {active && isPlaying && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md border border-sf-accent/40 text-sf-accent-2 shrink-0">
              {tr("En direct")}
            </span>
          )}
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => toggleFavorite(track)}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              fav ? 'text-rose-500' : 'text-slate-400 hover:text-slate-700 dark:hover:text-sf-text'
            }`}
            title={fav ? tr("Retirer des favoris") : tr("Ajouter aux favoris")}
            aria-label={fav ? tr("Retirer des favoris") : tr("Ajouter aux favoris")}
          >
            <Heart className={`w-4 h-4 ${fav ? 'fill-rose-500' : ''}`} />
          </button>
          <button
            onClick={() => addToQueue(track)}
            className="p-2 text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2 rounded-lg transition-colors cursor-pointer"
            title={tr("Ajouter à la file")}
            aria-label={tr("Ajouter à la file d'attente")}
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6 select-none pb-28">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-sf-text flex items-center gap-2">
          <Radio className="w-6 h-6 text-sf-accent-2" />
          {tr("Radios en ligne")}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {tr("Des milliers de stations en direct, gratuites, avec l'annuaire libre Radio Browser. Une connexion Internet est nécessaire.")}
        </p>
      </div>

      {favoriteStations.length > 0 && (
        <section className="space-y-3">
          <span className="text-xs font-semibold text-sf-accent dark:text-sf-accent-2 uppercase tracking-wider block">{tr("Mes radios")}</span>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {favoriteStations.map((t, i) => (
              <Row key={t.id} track={t} list={favoriteStations} idx={i} />
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr("Nom de la station…")}
              aria-label={tr("Rechercher une radio")}
              className="w-full pl-9 pr-3 py-2.5 bg-white dark:bg-sf-surface border border-slate-200 dark:border-sf-border rounded-xl text-sm text-slate-900 dark:text-sf-text focus:outline-none focus:border-sf-accent"
            />
          </div>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            aria-label={tr("Pays")}
            className="px-3 py-2.5 bg-white dark:bg-sf-surface border border-slate-200 dark:border-sf-border rounded-xl text-sm text-slate-900 dark:text-sf-text focus:outline-none focus:border-sf-accent"
          >
            {RADIO_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {tr(c.label)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          {['', ...RADIO_TAGS].map((t) => (
            <button
              key={t || 'all'}
              onClick={() => setTag(t)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                tag === t
                  ? 'bg-sf-accent border-sf-accent text-white'
                  : 'bg-white dark:bg-sf-surface border-slate-200 dark:border-sf-border text-slate-600 dark:text-slate-300 hover:border-sf-accent/50'
              }`}
            >
              {t || 'Toutes'}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" /> Recherche des stations…
          </div>
        ) : error ? (
          <div className="py-12 text-center space-y-3">
            <WifiOff className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm text-slate-500">{error}</p>
            <button
              onClick={() => setRetry((n) => n + 1)}
              className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              {tr("Réessayer")}
            </button>
          </div>
        ) : stations.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            {tr("Aucune station trouvée. Essaie un autre pays ou « Tous les pays ».")}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-sf-accent dark:text-sf-accent-2 uppercase tracking-wider">
                {stations.length} station{stations.length > 1 ? 's' : ''}
              </span>
              <button
                onClick={() => playTrack(stations[0], stations, 0)}
                className="text-xs font-semibold text-sf-accent-deep dark:text-sf-accent-2 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>{tr("Écouter la première")}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {stations.map((t, i) => (
                <Row key={t.id} track={t} list={stations} idx={i} />
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
