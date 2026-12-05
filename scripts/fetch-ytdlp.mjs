// Télécharge yt-dlp (binaire autonome) dans resources/bin pour que le paquet Windows
// puisse télécharger des vidéos YouTube. Le binaire n'est pas versionné : il est récupéré
// à la construction (npm run prepare:ytdlp), comme les outils d'electron-builder.
//
//   node scripts/fetch-ytdlp.mjs           (installe si absent)
//   node scripts/fetch-ytdlp.mjs --force   (met à jour vers la dernière version)
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync, chmodSync } from 'node:fs';
import { Readable } from 'node:stream';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WIN = process.platform === 'win32';
const DEST = join(ROOT, 'resources', 'bin', WIN ? 'yt-dlp.exe' : 'yt-dlp');
const URL = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${WIN ? 'yt-dlp.exe' : 'yt-dlp'}`;

if (existsSync(DEST) && !process.argv.includes('--force')) {
  console.log(`yt-dlp déjà présent (${Math.round(statSync(DEST).size / 1024 / 1024)} Mo) : ${DEST}`);
  process.exit(0);
}

mkdirSync(dirname(DEST), { recursive: true });
console.log('Téléchargement de yt-dlp…');

const res = await fetch(URL, { redirect: 'follow' });
if (!res.ok || !res.body) {
  console.error(`Échec du téléchargement (HTTP ${res.status}). Vérifie la connexion Internet.`);
  process.exit(1);
}

const tmp = `${DEST}.download`;
await new Promise((resolve, reject) => {
  const out = createWriteStream(tmp);
  out.on('error', reject);
  out.on('finish', resolve);
  Readable.fromWeb(res.body).pipe(out);
});

if (!WIN) {
  try {
    chmodSync(tmp, 0o755);
  } catch {
    /* permissions déjà correctes */
  }
}
try {
  unlinkSync(DEST);
} catch {
  /* pas encore de fichier */
}
renameSync(tmp, DEST);
console.log(`yt-dlp prêt : ${DEST} (${Math.round(statSync(DEST).size / 1024 / 1024)} Mo)`);
