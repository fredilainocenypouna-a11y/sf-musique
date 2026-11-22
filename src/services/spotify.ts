/**
 * Module Spotify (E1, E2, E3) pour SF Musique 3.0
 * Analyse des liens publics Spotify (oEmbed), import d'export de données JSON Spotify,
 * et appariement YouTube à la lecture sans contournement de DRM.
 */

import { Track, Playlist } from '../types';

export interface SpotifyLinkInfo {
  type: 'track' | 'album' | 'playlist' | 'unknown';
  id: string;
  cleanUrl: string;
}

export interface SpotifyPublicMetadata {
  title: string;
  authorName?: string;
  thumbnailUrl?: string;
  html?: string;
  searchQuery: string; // "Titre Artiste" pour correspondance YouTube
}

/**
 * Analyse une URL Spotify collée pour déterminer le type et l'identifiant.
 */
export function parseSpotifyUrl(urlStr: string): SpotifyLinkInfo | null {
  if (!urlStr || typeof urlStr !== 'string') return null;
  const trimmed = urlStr.trim();

  const match = trimmed.match(/open\.spotify\.com\/(track|album|playlist)\/([a-zA-Z0-9]+)/i);
  if (!match) return null;

  const type = match[1].toLowerCase() as 'track' | 'album' | 'playlist';
  const id = match[2];
  return {
    type,
    id,
    cleanUrl: `https://open.spotify.com/${type}/${id}`,
  };
}

/**
 * Récupère les métadonnées publiques via l'API officielle oEmbed de Spotify.
 * Ne nécessite aucune clé ni connexion utilisateur.
 */
export async function fetchSpotifyOEmbed(spotifyUrl: string): Promise<SpotifyPublicMetadata | null> {
  const parsed = parseSpotifyUrl(spotifyUrl);
  if (!parsed) return null;

  try {
    const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.cleanUrl)}`;
    const res = await fetch(oembedUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    const rawTitle = data.title || '';
    // Format typique Spotify oEmbed title: "Nom du titre" ou "Titre by Artiste"
    let title = rawTitle;
    let author = data.author_name || '';

    if (rawTitle.includes(' by ')) {
      const parts = rawTitle.split(' by ');
      title = parts[0].trim();
      if (!author) author = parts[1].trim();
    }

    const searchQuery = `${title} ${author}`.trim();

    return {
      title,
      authorName: author,
      thumbnailUrl: data.thumbnail_url,
      html: data.html,
      searchQuery,
    };
  } catch (err) {
    console.warn('Spotify oEmbed fetch failed, fallback title extraction:', err);
    return {
      title: `Spotify ${parsed.type} (${parsed.id})`,
      searchQuery: `Spotify ${parsed.id}`,
    };
  }
}

/**
 * Parse un fichier d'export de données JSON Spotify fourni par l'utilisateur
 * (ex: YourLibrary.json ou Playlist*.json).
 */
export function parseSpotifyDataExport(jsonContent: string): { playlists: Playlist[]; totalTracks: number } {
  try {
    const parsed = JSON.parse(jsonContent);
    const playlists: Playlist[] = [];
    let totalTracks = 0;

    // Format 1 : Export "YourLibrary.json" contenant "tracks" et/ou "albums"
    if (parsed.tracks && Array.isArray(parsed.tracks)) {
      const tracks: Track[] = parsed.tracks.map((t: any, idx: number) => {
        const title = t.track || t.title || t.name || 'Titre inconnu';
        const artist = t.artist || t.artistName || 'Artiste inconnu';
        const album = t.album || t.albumName;
        return {
          id: `sp_import_${Date.now()}_${idx}`,
          title,
          artist,
          album,
          duration: 180,
          source: 'youtube', // Sera résolu lors de la première écoute
        };
      });

      totalTracks += tracks.length;
      playlists.push({
        id: `pl_spotify_library_${Date.now()}`,
        name: 'Titres likés (Import Spotify)',
        description: 'Importé depuis votre export de données personnelles Spotify',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        tracks,
      });
    }

    // Format 2 : Export "playlists.json" contenant une liste de playlists
    if (parsed.playlists && Array.isArray(parsed.playlists)) {
      for (const pl of parsed.playlists) {
        const plName = pl.name || 'Playlist Spotify';
        const plItems = pl.items || pl.tracks || [];
        const tracks: Track[] = plItems.map((item: any, idx: number) => {
          const trackData = item.track || item;
          const title = trackData.trackName || trackData.name || trackData.title || 'Titre';
          const artist = trackData.artistName || trackData.artist || 'Artiste';
          const album = trackData.albumName || trackData.album;
          return {
            id: `sp_pl_${Date.now()}_${idx}`,
            title,
            artist,
            album,
            duration: 180,
            source: 'youtube',
          };
        });

        totalTracks += tracks.length;
        playlists.push({
          id: `pl_spotify_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          name: plName,
          description: 'Playlist importée depuis Spotify',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          tracks,
        });
      }
    }

    // Format 3 : Simple tableau de morceaux
    if (Array.isArray(parsed) && parsed.length > 0) {
      const tracks: Track[] = parsed.map((item: any, idx: number) => ({
        id: `sp_arr_${Date.now()}_${idx}`,
        title: item.title || item.track || item.name || 'Titre',
        artist: item.artist || item.artistName || 'Artiste',
        duration: 180,
        source: 'youtube',
      }));

      totalTracks += tracks.length;
      playlists.push({
        id: `pl_spotify_arr_${Date.now()}`,
        name: 'Export Spotify',
        description: 'Importé depuis un fichier JSON',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        tracks,
      });
    }

    return { playlists, totalTracks };
  } catch (e) {
    throw new Error('Le fichier sélectionné n’est pas un fichier JSON Spotify valide.');
  }
}
