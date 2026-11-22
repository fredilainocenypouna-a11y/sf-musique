import React, { useState } from 'react';
import {
  parseSpotifyUrl,
  fetchSpotifyOEmbed,
  parseSpotifyDataExport,
  SpotifyPublicMetadata,
} from '../services/spotify';
import { usePlayer } from '../context/PlayerContext';
import { useLang, t } from '../i18n';
import {
  X,
  Link,
  Upload,
  Search,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Music,
} from 'lucide-react';

interface SpotifyImportModalProps {
  onClose: () => void;
  onSearchYouTube: (query: string) => void;
}

export const SpotifyImportModal: React.FC<SpotifyImportModalProps> = ({
  onClose,
  onSearchYouTube,
}) => {
  const lang = useLang();
  const { createPlaylist } = usePlayer();
  const [tab, setTab] = useState<'link' | 'export' | 'advanced'>('link');

  // État E1 : Liens collés
  const [inputUrl, setInputUrl] = useState('');
  const [loadingOembed, setLoadingOembed] = useState(false);
  const [metadata, setMetadata] = useState<SpotifyPublicMetadata | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  // État E2 : Export de données JSON
  const [importSuccessMessage, setImportSuccessMessage] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const handleFetchLink = async () => {
    setLinkError(null);
    setMetadata(null);
    const parsed = parseSpotifyUrl(inputUrl);
    if (!parsed) {
      setLinkError(t("Veuillez coller un lien Spotify valide (ex: open.spotify.com/track/...)"));
      return;
    }

    setLoadingOembed(true);
    try {
      const meta = await fetchSpotifyOEmbed(inputUrl);
      if (meta) {
        setMetadata(meta);
      } else {
        setLinkError(t("Impossible de récupérer les informations publiques de ce lien Spotify."));
      }
    } catch {
      setLinkError(t("Erreur de connexion au service oEmbed Spotify."));
    } finally {
      setLoadingOembed(false);
    }
  };

  const handleJsonFile = (file: File) => {
    setImportError(null);
    setImportSuccessMessage(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const res = parseSpotifyDataExport(text);
        for (const pl of res.playlists) {
          createPlaylist(pl.name, pl.description);
        }
        setImportSuccessMessage(
          t("{count} playlist(s) et {tracks} titres importés dans votre bibliothèque !", {
            count: res.playlists.length,
            tracks: res.totalTracks,
          })
        );
      } catch (err: any) {
        setImportError(err.message || t("Fichier JSON non reconnu."));
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-3xl p-6 max-w-xl w-full shadow-2xl text-slate-900 dark:text-sf-text animate-in fade-in">
        {/* En-tête */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-sf-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
              <Music className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {t("Outils Spotify (Module E)")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("Liens partagés, import de bibliothèque et télécommande légale")}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Onglets E1, E2, E3 */}
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-sf-border py-3 text-xs font-semibold">
          <button
            onClick={() => setTab('link')}
            className={`px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 ${
              tab === 'link' ? 'bg-sf-accent text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Link className="w-3.5 h-3.5" />
            {t("Coller un lien (E1)")}
          </button>
          <button
            onClick={() => setTab('export')}
            className={`px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 ${
              tab === 'export' ? 'bg-sf-accent text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            {t("Export de données (E2)")}
          </button>
          <button
            onClick={() => setTab('advanced')}
            className={`px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 ${
              tab === 'advanced' ? 'bg-sf-accent text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            {t("Mode avancé (E3)")}
          </button>
        </div>

        {/* E1 : Lien collé */}
        {tab === 'link' && (
          <div className="py-4 space-y-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              {t("Collez l'adresse d'un morceau, album ou playlist Spotify pour afficher ses métadonnées et lancer la correspondance sur YouTube sans DRM.")}
            </p>

            <div className="flex gap-2">
              <input
                type="text"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                placeholder="https://open.spotify.com/track/..."
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-sf-bg border border-slate-300 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sf-accent"
              />
              <button
                onClick={handleFetchLink}
                disabled={loadingOembed || !inputUrl.trim()}
                className="px-5 py-2.5 rounded-xl bg-sf-accent hover:bg-sf-accent-deep disabled:opacity-50 text-white text-sm font-semibold transition-colors"
              >
                {loadingOembed ? t("Recherche…") : t("Analyser")}
              </button>
            </div>

            {linkError && (
              <p className="text-xs text-rose-400 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {linkError}
              </p>
            )}

            {metadata && (
              <div className="bg-slate-50 dark:bg-sf-bg border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-4 animate-in fade-in">
                {metadata.thumbnailUrl && (
                  <img
                    src={metadata.thumbnailUrl}
                    alt=""
                    className="w-20 h-20 rounded-xl object-cover shrink-0 shadow-md"
                  />
                )}
                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <h4 className="font-bold text-base text-slate-900 dark:text-white truncate">
                    {metadata.title}
                  </h4>
                  {metadata.authorName && (
                    <p className="text-xs text-slate-400 mt-0.5">{metadata.authorName}</p>
                  )}
                  <button
                    onClick={() => {
                      onClose();
                      onSearchYouTube(metadata.searchQuery);
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sf-accent hover:bg-sf-accent-deep text-white text-xs font-bold transition-all shadow-md"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {t("Trouver et écouter sur YouTube")}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* E2 : Import export de données Spotify */}
        {tab === 'export' && (
          <div className="py-4 space-y-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              {t("Demandez votre export de données sur votre compte Spotify, puis glissez le fichier JSON ci-dessous (YourLibrary.json ou Playlists.json). Vos playlists deviendront des playlists SF Musique avec appariement automatique au moment de la lecture.")}
            </p>

            <label className="border-2 border-dashed border-slate-300 dark:border-slate-800 rounded-2xl p-8 flex flex-col items-center justify-center cursor-pointer hover:border-sf-accent transition-colors text-center">
              <Upload className="w-10 h-10 text-slate-400 mb-2" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                {t("Sélectionnez votre fichier JSON Spotify")}
              </span>
              <span className="text-xs text-slate-400 mt-1">
                {t("Glissez-déposez ici (ex: YourLibrary.json)")}
              </span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  if (e.target.files?.[0]) handleJsonFile(e.target.files[0]);
                }}
                className="hidden"
              />
            </label>

            {importSuccessMessage && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{importSuccessMessage}</span>
              </div>
            )}

            {importError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{importError}</span>
              </div>
            )}
          </div>
        )}

        {/* E3 : Mode avancé Spotify Connect */}
        {tab === 'advanced' && (
          <div className="py-4 space-y-3 text-xs text-slate-400 leading-relaxed">
            <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-200">
              <span className="font-bold block mb-1">{t("Cadre légal & technique Spotify (2026)")}</span>
              {t("L'accès au lecteur Spotify intégré (Web Playback SDK) requiert le DRM Widevine, incompatible avec les moteurs libres standards. SF Musique ne stocke aucune donnée privée et privilégie l'écoute légale via YouTube ou Jamendo.")}
            </div>

            <h4 className="font-bold text-white text-sm">{t("Pour les abonnés Spotify Premium")}</h4>
            <ol className="list-decimal pl-4 space-y-1">
              <li>{t("Créez votre application personnelle sur le portail développeur Spotify.")}</li>
              <li>{t("Configurez votre propre Client ID personnel.")}</li>
              <li>{t("Pilotez l'application officielle Spotify en mode télécommande sans extraction de flux.")}</li>
            </ol>
          </div>
        )}
      </div>
    </div>
  );
};
