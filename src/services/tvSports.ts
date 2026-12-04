import type { TvChannel } from './tv';

/**
 * Sport international — chaînes FAST (gratuites, financées par la publicité)
 * éditées par les ayants droit eux-mêmes et référencées publiquement par
 * l'annuaire iptv-org. Aucun flux de rediffusion pirate n'est inclus.
 *
 * Chaque adresse a été testée le 4 décembre 2026 : réponse HTTP 200 et
 * manifeste HLS valide (#EXTM3U). Les flux qui ne répondaient pas
 * (Olympic Channel, The Cycling Channel) ont été écartés.
 */
export const SPORT_CHANNELS: TvChannel[] = [
  {
    id: 'tv_sport_fifa_fr',
    name: 'FIFA+ (français)',
    url: 'https://37b4c228.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmFrdXRlblRWLWZyX0ZJRkFQbHVzRnJlbmNoX0hMUw/playlist.m3u8',
    group: 'Sport',
  },
  {
    id: 'tv_sport_fifa_en',
    name: 'FIFA+ (English)',
    url: 'https://95cedebd.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/Vml6aW9fRklGQVBsdXNFbmdsaXNoX0hMUw/playlist.m3u8',
    group: 'Sport',
  },
  {
    id: 'tv_sport_redbull',
    name: 'Red Bull TV',
    url: 'https://rbmn-live.akamaized.net/hls/live/590964/BoRB-AT/master.m3u8',
    group: 'Sport',
  },
  {
    id: 'tv_sport_equipe',
    name: "L'Équipe",
    url: 'https://dq37unyetkpcz.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-m04j89j7k5gtp/LEquipe_FR.m3u8',
    group: 'Sport',
  },
  {
    id: 'tv_sport_bein_xtra',
    name: 'beIN SPORTS XTRA',
    url: 'https://bein-xtra-bein.amagi.tv/playlist.m3u8',
    group: 'Sport',
  },
  {
    id: 'tv_sport_tennis',
    name: 'Tennis Channel',
    url: 'https://cdn-ue1-prod.tsv2.amagi.tv/linear/amg01444-tennischannelth-tennischannelnl-samsungnl/playlist.m3u8',
    group: 'Sport',
  },
  {
    id: 'tv_sport_africa24',
    name: 'Africa 24 Sport',
    url: 'https://africa24.vedge.infomaniak.com/livecast/ik:africa24sport/manifest.m3u8',
    group: 'Sport',
  },
  {
    id: 'tv_sport_nhl',
    name: 'NHL Network',
    url: 'https://nhl-firetv.amagi.tv/playlist.m3u8',
    group: 'Sport',
  },
];
