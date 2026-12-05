// Téléchargement de vidéos YouTube — stockage dans l'espace privé de l'application.
//
// Les fichiers vont dans <userData>/media/youtube : jamais dans le dossier
// Téléchargements de Windows, et, dans le paquet du Microsoft Store, jamais hors
// du dossier virtuel de l'application. Chaque vidéo terminée est ajoutée à la
// vidéothèque (onglet Vidéos) pour être lue hors connexion.
//
// L'extraction et l'assemblage audio/vidéo sont confiés à yt-dlp
// (resources/bin/yt-dlp.exe, versionné par scripts/fetch-ytdlp.mjs) avec le FFmpeg
// fourni par l'application. Aucun module Node ne dépend de la version de YouTube.
const { app, ipcMain } = require("electron");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const MAX_ITEMS = 200;
const NO_BIN =
  "yt-dlp est absent de l'application. Lance « npm run prepare:ytdlp » puis reconstruis l'application.";

let senderWindow = null;
const active = new Map(); // id -> { proc, cancelled }

const binPath = () => {
  if (process.env.SF_YTDLP) return process.env.SF_YTDLP;
  const name = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";
  return app && app.isPackaged
    ? path.join(process.resourcesPath, "bin", name)
    : path.join(__dirname, "resources", "bin", name);
};

/** FFmpeg fourni avec l'application (même recherche que la vidéothèque). */
function findFfmpeg() {
  const cands = [];
  if (process.env.SF_FFMPEG) cands.push(process.env.SF_FFMPEG);
  try {
    cands.push(require("@ffmpeg-installer/ffmpeg").path);
  } catch {
    /* paquet absent */
  }
  for (const c of cands) {
    const real = c
      .replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep)
      .replace("app.asar/", "app.asar.unpacked/");
    if (fs.existsSync(real)) return real;
    if (fs.existsSync(c)) return c;
  }
  return "";
}

const mediaDir = () => path.join(app.getPath("userData"), "media", "youtube");
const historyFile = () => path.join(app.getPath("userData"), "youtube-downloads.json");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}
function readHistory() {
  try {
    const j = JSON.parse(fs.readFileSync(historyFile(), "utf8"));
    return Array.isArray(j.items) ? j : { items: [] };
  } catch {
    return { items: [] };
  }
}
function writeHistory(state) {
  try {
    fs.writeFileSync(historyFile(), JSON.stringify(state, null, 2));
  } catch {
    /* disque indisponible : l'interface garde l'état en mémoire */
  }
}
function cleanName(value) {
  return (
    String(value || "Vidéo YouTube")
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
      .replace(/[. ]+$/g, "")
      .slice(0, 140) || "Vidéo YouTube"
  );
}
function emit(item) {
  if (senderWindow && !senderWindow.isDestroyed()) senderWindow.webContents.send("ytdl:update", item);
}
function update(id, patch) {
  const state = readHistory();
  const i = state.items.findIndex((x) => x.id === id);
  if (i < 0) return null;
  state.items[i] = { ...state.items[i], ...patch, updatedAt: Date.now() };
  state.items = state.items.slice(-MAX_ITEMS);
  writeHistory(state);
  emit(state.items[i]);
  return state.items[i];
}

/** Identifiant de la vidéo, pour prévenir les doublons. */
function videoIdOf(url) {
  const m = /(?:v=|\/shorts\/|youtu\.be\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/.exec(String(url));
  return m ? m[1] : "";
}

function killTree(proc) {
  if (!proc || proc.killed || proc.exitCode !== null) return;
  if (process.platform === "win32") {
    try {
      spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      return;
    } catch {
      /* on retombe sur kill() */
    }
  }
  try {
    proc.kill("SIGKILL");
  } catch {
    /* déjà terminé */
  }
}

/**
 * Télécharge une vidéo YouTube dans `dir` (dossier privé de l'application).
 * `hooks.onUpdate` reçoit { status, received, total, path }.
 * Exporté pour les tests.
 */
function downloadVideo(url, dir, hooks = {}) {
  return new Promise((resolve, reject) => {
    const bin = binPath();
    if (!fs.existsSync(bin)) return reject(new Error(NO_BIN));
    ensureDir(dir);
    const tempDir = path.join(dir, ".parts");
    ensureDir(tempDir);

    const ffmpeg = findFfmpeg();
    const args = [
      "--no-playlist",
      "--newline",
      "--no-warnings",
      "--no-mtime",
      "--paths",
      `home:${dir}`,
      "--paths",
      `temp:${tempDir}`,
      "--output",
      "%(title)s [%(id)s].%(ext)s",
      "--format",
      "bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b",
      "--merge-output-format",
      "mp4",
      "--progress-template",
      "download:SFDL %(progress.downloaded_bytes)s %(progress.total_bytes)s",
      "--print",
      "after_move:filepath",
    ];
    if (ffmpeg) args.push("--ffmpeg-location", path.dirname(ffmpeg));
    args.push("--", String(url));

    let proc;
    try {
      proc = spawn(bin, args, { windowsHide: true });
    } catch (e) {
      return reject(e);
    }
    if (hooks.proc) hooks.proc(proc);

    let stderr = "";
    let finalPath = "";
    let buffer = "";

    const handleLine = (line) => {
      const text = line.trim();
      if (!text) return;
      const progress = /^SFDL\s+(\S+)\s+(\S+)/.exec(text);
      if (progress) {
        const received = Number(progress[1]) || 0;
        const total = Number(progress[2]) || 0;
        if (hooks.onUpdate) hooks.onUpdate({ status: "downloading", received, total });
        return;
      }
      if (/\.(mp4|mkv|webm|m4v)$/i.test(text) && path.isAbsolute(text)) finalPath = text;
    };

    proc.stdout.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      lines.forEach(handleLine);
    });
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
      if (stderr.length > 4000) stderr = stderr.slice(-4000);
    });
    proc.on("error", (e) => reject(new Error("Impossible de lancer yt-dlp : " + e.message)));
    proc.on("close", (code) => {
      if (buffer) handleLine(buffer);
      if (code !== 0) {
        const message = (stderr.match(/ERROR:\s*(.+)/) || [, ""])[1].trim();
        return reject(new Error(message || `yt-dlp s'est arrêté avec le code ${code}.`));
      }
      if (!finalPath || !fs.existsSync(finalPath)) {
        // Repli : le fichier le plus récent du dossier.
        try {
          const newest = fs
            .readdirSync(dir)
            .filter((n) => /\.(mp4|mkv|webm|m4v)$/i.test(n))
            .map((n) => ({ n, t: fs.statSync(path.join(dir, n)).mtimeMs }))
            .sort((a, b) => b.t - a.t)[0];
          if (newest) finalPath = path.join(dir, newest.n);
        } catch {
          /* dossier vide */
        }
      }
      if (!finalPath || !fs.existsSync(finalPath)) return reject(new Error("Le fichier téléchargé est introuvable."));
      const bytes = fs.statSync(finalPath).size;
      if (hooks.onUpdate) hooks.onUpdate({ status: "completed", received: bytes, total: bytes, path: finalPath });
      resolve({ path: finalPath, videoId: videoIdOf(url), title: path.basename(finalPath), bytes });
    });
  });
}

/* ------------------------------ IPC ------------------------------ */

async function start(item, url) {
  const ctrl = { proc: null, cancelled: false };
  active.set(item.id, ctrl);
  update(item.id, { status: "downloading", error: null, received: 0, total: 0 });
  try {
    const res = await downloadVideo(url, mediaDir(), {
      proc: (proc) => {
        ctrl.proc = proc;
        if (ctrl.cancelled) killTree(proc);
      },
      onUpdate: (patch) => {
        if (ctrl.cancelled) return;
        update(item.id, patch);
      },
    });
    if (ctrl.cancelled) {
      try {
        fs.unlinkSync(res.path);
      } catch {
        /* fichier déjà absent */
      }
      return;
    }
    // Ajoute la vidéo à la vidéothèque : elle apparaît dans l'onglet Vidéos, lisible hors connexion.
    try {
      require("./videolib.cjs").addFiles([res.path]);
    } catch {
      /* la vidéothèque reste utilisable sans cette entrée */
    }
    update(item.id, {
      status: "completed",
      path: res.path,
      filename: path.basename(res.path),
      videoId: res.videoId,
      received: res.bytes,
      total: res.bytes,
    });
  } catch (e) {
    const message = ctrl.cancelled ? null : String((e && e.message) || e).slice(0, 500);
    update(item.id, { status: ctrl.cancelled ? "cancelled" : "error", error: message, path: null });
  } finally {
    active.delete(item.id);
  }
}

function register(getWindow) {
  senderWindow = null;
  ipcMain.handle("ytdl:list", () => {
    senderWindow = getWindow();
    return readHistory().items.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  });

  ipcMain.handle("ytdl:start", (e, rawUrl) => {
    senderWindow = getWindow();
    if (!fs.existsSync(binPath())) throw new Error(NO_BIN);
    const url = String(rawUrl || "").trim();
    if (!/^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(url) || !videoIdOf(url)) {
      throw new Error("Lien YouTube non reconnu. Colle une adresse https://www.youtube.com/watch?v=…");
    }
    const videoId = videoIdOf(url);
    // Déjà téléchargée ? On renvoie l'entrée existante (avec son fichier) au lieu
    // de créer un doublon : l'interface peut ainsi proposer d'ouvrir la vidéo.
    const already = readHistory().items.find((x) => x.videoId === videoId && x.status === "completed");
    if (already && already.path && fs.existsSync(already.path)) {
      emit(already);
      return {
        ok: true,
        duplicate: true,
        id: already.id,
        item: {
          id: already.id,
          title: already.title,
          filename: already.filename || path.basename(already.path),
          path: already.path,
          bytes: already.received || 0,
        },
      };
    }
    // Entrée marquée « terminée » dont le fichier a disparu : on la relance
    // plutôt que d'empiler une seconde ligne identique.
    if (already) {
      const old = readHistory();
      const i = old.items.findIndex((x) => x.id === already.id);
      old.items[i] = {
        ...old.items[i],
        url,
        status: "queued",
        error: null,
        path: null,
        filename: null,
        received: 0,
        total: 0,
        updatedAt: Date.now(),
      };
      writeHistory(old);
      emit(old.items[i]);
      start(old.items[i], url).catch(() => {});
      return { ok: true, id: already.id, restart: true };
    }

    const id = `yt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const item = {
      id,
      url,
      videoId,
      title: "Vidéo YouTube",
      filename: null,
      path: null,
      status: "queued",
      received: 0,
      total: 0,
      error: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const state = readHistory();
    state.items.push(item);
    state.items = state.items.slice(-MAX_ITEMS);
    writeHistory(state);
    start(item, url).catch(() => {});
    return { ok: true, id };
  });

  ipcMain.handle("ytdl:cancel", (e, id) => {
    const ctrl = active.get(String(id));
    if (!ctrl) return false;
    ctrl.cancelled = true;
    killTree(ctrl.proc);
    update(String(id), { status: "cancelled", error: null });
    return true;
  });

  ipcMain.handle("ytdl:remove", (e, id) => {
    if (active.has(String(id))) return false;
    const state = readHistory();
    const i = state.items.findIndex((x) => x.id === id);
    if (i < 0) return false;
    const item = state.items[i];
    if (item.path) {
      try {
        fs.unlinkSync(item.path);
      } catch {
        /* déjà supprimé à la main */
      }
    }
    state.items.splice(i, 1);
    writeHistory(state);
    return true;
  });

  /** Taille occupée par les vidéos YouTube de l'application. */
  ipcMain.handle("ytdl:storage", () => {
    let bytes = 0;
    let count = 0;
    try {
      for (const name of fs.readdirSync(mediaDir())) {
        const p = path.join(mediaDir(), name);
        try {
          const st = fs.statSync(p);
          if (st.isFile()) {
            bytes += st.size;
            count++;
          }
        } catch {
          /* entrée disparue */
        }
      }
    } catch {
      /* dossier pas encore créé */
    }
    return { bytes, count, private: true };
  });
}

module.exports = { register, downloadVideo, mediaDir, binPath, videoIdOf };
