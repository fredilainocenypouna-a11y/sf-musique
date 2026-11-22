// Bibliothèque vidéo locale (cœur sans Electron, donc testable) :
// dossiers et fichiers choisis par l'utilisateur, analyse des dossiers, et diffusion avec lecture « par morceaux » (Range).
// Les vidéos ne sont jamais copiées : on garde seulement leur chemin sur le disque.
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

// Recherche de FFmpeg : paquet @ffmpeg-installer (fourni avec l'application), puis variable SF_FFMPEG, puis PATH système.
function findFfmpeg() {
  const cands = [];
  if (process.env.SF_FFMPEG) cands.push(process.env.SF_FFMPEG);
  try { cands.push(require("@ffmpeg-installer/ffmpeg").path); } catch { /* paquet absent */ }
  for (const c of cands) {
    const real = c.replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep).replace("app.asar/", "app.asar.unpacked/");
    if (fs.existsSync(real)) return real;
    if (fs.existsSync(c)) return c;
  }
  return "ffmpeg"; // PATH système (échouera proprement si absent)
}

/** Lit la durée et les codecs depuis la sortie de « ffmpeg -i » (pas besoin de ffprobe). */
function parseProbe(text) {
  const out = { duration: 0, video: "", audio: "", width: 0, height: 0 };
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
  if (d) out.duration = Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]);
  const v = /Stream #[^\n]*Video:\s*([a-z0-9_]+)[^\n]*?(\d{2,5})x(\d{2,5})/i.exec(text);
  if (v) { out.video = v[1]; out.width = Number(v[2]); out.height = Number(v[3]); }
  const a = /Stream #[^\n]*Audio:\s*([a-z0-9_]+)/i.exec(text);
  if (a) out.audio = a[1];
  return out;
}

const EXTENSIONS = ["mp4", "m4v", "mkv", "webm", "mov", "avi", "wmv", "flv", "ts", "m2ts", "3gp", "ogv", "mpg", "mpeg"];
const VIDEO_RE = new RegExp("\\.(" + EXTENSIONS.join("|") + ")$", "i");
const MIME = {
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo", ".wmv": "video/x-ms-wmv", ".flv": "video/x-flv", ".ts": "video/mp2t", ".m2ts": "video/mp2t",
  ".3gp": "video/3gpp", ".ogv": "video/ogg", ".mpg": "video/mpeg", ".mpeg": "video/mpeg"
};

function createVideoLib({ configFile, platform = process.platform }) {
  const WIN = platform === "win32";
  const norm = (p) => (WIN ? path.resolve(p).toLowerCase() : path.resolve(p));
  const inside = (p, root) => {
    const n = norm(p), r = norm(root);
    return n === r || n.startsWith(r + path.sep);
  };

  let folders = [];
  let files = [];
  let excludedFiles = [];
  try {
    const j = JSON.parse(fs.readFileSync(configFile, "utf8"));
    folders = Array.isArray(j.folders) ? j.folders.filter((x) => typeof x === "string") : [];
    files = Array.isArray(j.files) ? j.files.filter((x) => typeof x === "string") : [];
    excludedFiles = Array.isArray(j.excludedFiles) ? j.excludedFiles.filter((x) => typeof x === "string") : [];
  } catch { /* première utilisation */ }
  const save = () => { try { fs.writeFileSync(configFile, JSON.stringify({ folders, files, excludedFiles })); } catch { /* disque en lecture seule : sans gravité */ } };

  const isAllowed = (p) =>
    typeof p === "string" && p.length < 4096 && !p.includes("\0") && path.isAbsolute(p) && VIDEO_RE.test(p) &&
    (files.some((f) => norm(f) === norm(p)) || folders.some((f) => inside(p, f)));

  function addFolder(dir) {
    if (typeof dir !== "string" || !dir || !path.isAbsolute(dir)) return;
    if (folders.some((f) => inside(dir, f))) {
      const before = excludedFiles.length;
      excludedFiles = excludedFiles.filter((f) => !inside(f, dir)); // réinscrire le dossier réactive ses vidéos masquées
      if (excludedFiles.length !== before) save();
      return; // déjà couvert par un dossier parent
    }
    folders = folders.filter((f) => !inside(f, dir)); // le dossier parent remplace ses sous-dossiers
    files = files.filter((f) => !inside(f, dir)); // et ses fichiers isolés
    folders.push(path.resolve(dir));
    excludedFiles = excludedFiles.filter((f) => !inside(f, dir));
    save();
  }

  function addFiles(list) {
    let n = 0;
    for (const f of Array.isArray(list) ? list : []) {
      if (typeof f !== "string" || !path.isAbsolute(f) || !VIDEO_RE.test(f)) continue;
      excludedFiles = excludedFiles.filter((x) => norm(x) !== norm(f));
      if (folders.some((d) => inside(f, d)) || files.some((x) => norm(x) === norm(f))) continue;
      files.push(path.resolve(f));
      n++;
    }
    if (n) save();
    return n;
  }

  function remove(p) {
    if (typeof p !== "string") return;
    folders = folders.filter((f) => norm(f) !== norm(p));
    files = files.filter((f) => norm(f) !== norm(p));
    save();
  }

  async function walk(dir, out, limit) {
    let entries;
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (out.length >= limit) return;
      if (e.name.startsWith(".") || e.name.startsWith("$")) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full, out, limit);
      else if (e.isFile() && VIDEO_RE.test(e.name) && !excludedFiles.some((x) => norm(x) === norm(full))) {
        try {
          const st = await fs.promises.stat(full);
          out.push({ path: full, size: st.size, mtimeMs: Math.round(st.mtimeMs) });
        } catch { /* fichier disparu pendant l'analyse */ }
      }
    }
  }

  /** Analyse tous les dossiers et vérifie les fichiers isolés. */
  async function scan() {
    const out = [];
    const missingFolders = [];
    for (const f of folders) {
      let ok = false;
      try { ok = (await fs.promises.stat(f)).isDirectory(); } catch { /* introuvable */ }
      if (!ok) { missingFolders.push(f); continue; }
      await walk(f, out, 50000);
    }
    const seen = new Set(out.map((e) => norm(e.path)));
    for (const f of files) {
      if (excludedFiles.some((x) => norm(x) === norm(f))) continue;
      if (seen.has(norm(f))) continue;
      try {
        const st = await fs.promises.stat(f);
        if (st.isFile()) { out.push({ path: f, size: st.size, mtimeMs: Math.round(st.mtimeMs) }); seen.add(norm(f)); }
      } catch { /* fichier déplacé ou supprimé : il sera signalé « introuvable » */ }
    }
    return { entries: out, missingFolders };
  }

  /** Masque un fichier de la vidéothèque sans supprimer le fichier physique. */
  function excludeFile(p) {
    if (typeof p !== "string" || !path.isAbsolute(p)) return;
    if (!excludedFiles.some((x) => norm(x) === norm(p))) excludedFiles.push(path.resolve(p));
    files = files.filter((x) => norm(x) !== norm(p));
    save();
  }

  const state = () => ({ folders: folders.slice(), files: files.slice(), excludedFiles: excludedFiles.slice() });

  /** Réponse HTTP avec prise en charge de « Range » (nécessaire pour avancer dans une vidéo). */
  function serve(req, res) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD", "Cache-Control": "no-store" });
      return res.end();
    }

    let p = "";
    try { p = new URL(req.url || "", "http://localhost").searchParams.get("p") || ""; } catch { /* adresse invalide */ }
    if (!isAllowed(p)) {
      res.writeHead(403, { "Cache-Control": "no-cache" });
      return res.end();
    }

    fs.stat(p, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404, { "Cache-Control": "no-cache" });
        return res.end();
      }

      const type = MIME[path.extname(p).toLowerCase()] || "application/octet-stream";
      const base = {
        "Content-Type": type,
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-cache",
        "Content-Disposition": "inline",
        "Last-Modified": st.mtime.toUTCString(),
        "ETag": `W/"${st.size.toString(16)}-${Math.trunc(st.mtimeMs).toString(16)}"`
      };

      // Chromium demande généralement une plage (Range) pour lire les métadonnées,
      // puis pour avancer dans le fichier. Un Range invalide reçoit 416.
      const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || "").trim());
      if (range && st.size > 0) {
        let start = range[1] === "" ? NaN : Number(range[1]);
        let end = range[2] === "" ? NaN : Number(range[2]);
        if (Number.isNaN(start) && !Number.isNaN(end)) {
          const suffixLength = end;
          if (suffixLength <= 0) {
            res.writeHead(416, { ...base, "Content-Range": `bytes */${st.size}` });
            return res.end();
          }
          start = Math.max(0, st.size - suffixLength);
          end = st.size - 1;
        }
        if (Number.isNaN(end) || end >= st.size) end = st.size - 1;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= st.size) {
          res.writeHead(416, { ...base, "Content-Range": `bytes */${st.size}`, "Content-Length": 0 });
          return res.end();
        }

        const length = end - start + 1;
        res.writeHead(206, {
          ...base,
          "Content-Range": `bytes ${start}-${end}/${st.size}`,
          "Content-Length": length
        });
        if (req.method === "HEAD") return res.end();
        const stream = fs.createReadStream(p, { start, end });
        stream.on("error", () => { if (!res.destroyed) res.destroy(); });
        res.on("close", () => stream.destroy());
        return stream.pipe(res);
      }

      res.writeHead(200, { ...base, "Content-Length": st.size });
      if (req.method === "HEAD") return res.end();
      const stream = fs.createReadStream(p);
      stream.on("error", () => { if (!res.destroyed) res.destroy(); });
      res.on("close", () => stream.destroy());
      stream.pipe(res);
    });
  }

  const ffmpegPath = findFfmpeg();
  let encCache = null;
  /** Encodeurs disponibles dans ce FFmpeg (mis en cache) : on préfère WebM (VP8 + Opus), lisible par Chromium même sans codecs H.264. */
  function encoders() {
    if (encCache) return encCache;
    let txt = "";
    try { txt = require("child_process").spawnSync(ffmpegPath, ["-hide_banner", "-encoders"], { windowsHide: true, encoding: "utf8" }).stdout || ""; } catch { /* ignore */ }
    const has = (n) => new RegExp("\\s" + n + "\\s").test(txt);
    encCache = { vp8: has("libvpx"), opus: has("libopus"), vorbis: has("libvorbis"), x264: has("libx264") || txt === "" };
    return encCache;
  }
  const procs = new Set();

  function probe(p) {
    return new Promise((resolve) => {
      let err = "";
      let child;
      try { child = spawn(ffmpegPath, ["-hide_banner", "-i", p], { windowsHide: true }); } catch (e) { return resolve({ error: String(e && e.message || e) }); }
      child.stderr.on("data", (d) => { err += d.toString("utf8"); });
      child.on("error", (e) => resolve({ error: "FFmpeg introuvable : " + e.message }));
      child.on("close", () => resolve(parseProbe(err)));
    });
  }

  function getParam(req, name) {
    try { return new URL(req.url || "", "http://localhost").searchParams.get(name) || ""; } catch { return ""; }
  }

  /** /__probe?p=… : durée et codecs de la vidéo (JSON). */
  async function serveProbe(req, res) {
    const p = getParam(req, "p");
    if (!isAllowed(p)) { res.writeHead(403); return res.end(); }
    const info = await probe(p);
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ ...info, ffmpeg: ffmpegPath }));
  }

  /** Lance FFmpeg et diffuse sa sortie ; les en-têtes ne partent qu'au premier octet produit (les erreurs restent visibles). */
  function runFfmpeg(req, res, args, mime) {
    if (req.method === "HEAD") { res.writeHead(200, { "Content-Type": mime, "Cache-Control": "no-store" }); return res.end(); }
    const fail = (msg) => {
      if (res.headersSent) { if (!res.writableEnded) res.end(); return; }
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end(msg);
    };
    let child;
    try { child = spawn(ffmpegPath, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }); }
    catch (e) { return fail("Impossible de lancer FFmpeg : " + (e && e.message || e)); }
    procs.add(child);
    let started = false, stderr = "";
    child.stderr.on("data", (d) => { stderr += d.toString("utf8"); if (stderr.length > 4000) stderr = stderr.slice(-4000); });
    child.on("error", (e) => fail("FFmpeg introuvable ou non exécutable : " + e.message + " (" + ffmpegPath + ")"));
    child.stdout.once("data", (chunk) => {
      started = true;
      res.writeHead(200, { "Content-Type": mime, "Cache-Control": "no-store", "Accept-Ranges": "none" });
      res.write(chunk);
      child.stdout.pipe(res);
    });
    child.on("close", (code) => {
      procs.delete(child);
      if (!started) fail("FFmpeg s'est arrêté sans produire de données (code " + code + ").\n" + stderr.trim());
      else if (!res.writableEnded) res.end();
    });
    const stop = () => { try { child.kill(); } catch { /* déjà terminé */ } };
    res.on("close", stop);
    req.on("aborted", stop);
  }

  function baseArgs(req) {
    const p = getParam(req, "p");
    if (!isAllowed(p)) return null;
    const ssRaw = Number(getParam(req, "ss"));
    const ss = Number.isFinite(ssRaw) && ssRaw > 0 ? ssRaw : 0;
    const a = ["-hide_banner", "-loglevel", "error", "-nostdin"];
    if (ss > 0) a.push("-ss", String(ss));
    a.push("-i", p);
    return a;
  }

  /** /__transcode : MP4/WebM converti à la volée (premier secours). */
  function serveTranscode(req, res) {
    const args = baseArgs(req);
    if (!args) { res.writeHead(403); return res.end(); }
    const enc = encoders();
    const useWebm = enc.vp8 && (enc.opus || enc.vorbis) && getParam(req, "fmt") !== "mp4";
    if (useWebm) {
      args.push("-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn",
        "-vf", "scale='min(1280,iw)':-2,format=yuv420p",
        "-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8", "-threads", "4",
        "-b:v", "3M", "-crf", "12", "-g", "90", "-auto-alt-ref", "0",
        "-c:a", enc.opus ? "libopus" : "libvorbis", "-b:a", "160k", "-ac", "2",
        "-flush_packets", "1", "-f", "webm", "pipe:1");
    } else {
      args.push("-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn",
        "-vf", "scale='min(1920,iw)':-2:force_original_aspect_ratio=decrease,format=yuv420p",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-profile:v", "high", "-level", "4.2",
        "-c:a", "aac", "-b:a", "192k", "-ac", "2",
        "-movflags", "frag_keyframe+empty_moov+default_base_moof", "-f", "mp4", "pipe:1");
    }
    runFfmpeg(req, res, args, useWebm ? "video/webm" : "video/mp4");
  }

  /** /__frames : images JPEG successives (25 par seconde), décodées par FFmpeg — ne dépend d'aucun codec de Chromium. */
  function serveFrames(req, res) {
    const args = baseArgs(req);
    if (!args) { res.writeHead(403); return res.end(); }
    args.push("-an", "-sn", "-dn", "-vf", "fps=25,scale=-2:'min(720,ih)',format=yuvj420p",
      "-c:v", "mjpeg", "-q:v", "5", "-f", "image2pipe", "pipe:1");
    runFfmpeg(req, res, args, "application/octet-stream");
  }

  /** /__audio : piste audio seule (WebM/Opus), qui sert d'horloge à la lecture des images. */
  function serveAudio(req, res) {
    const args = baseArgs(req);
    if (!args) { res.writeHead(403); return res.end(); }
    const enc = encoders();
    args.push("-vn", "-sn", "-dn", "-map", "0:a:0", "-c:a", enc.opus ? "libopus" : "libvorbis", "-b:a", "160k", "-ac", "2", "-f", "webm", "pipe:1");
    runFfmpeg(req, res, args, "audio/webm");
  }

  /** /__pcm : audio brut (PCM 32 bits flottant, 48 kHz, stéréo) lu par Web Audio — aucun codec de Chromium n'est nécessaire. */
  function servePcm(req, res) {
    const args = baseArgs(req);
    if (!args) { res.writeHead(403); return res.end(); }
    args.push("-vn", "-sn", "-dn", "-map", "0:a:0", "-ar", "48000", "-ac", "2", "-f", "f32le", "pipe:1");
    runFfmpeg(req, res, args, "application/octet-stream");
  }

  function shutdown() { for (const c of procs) { try { c.kill(); } catch { /* ignore */ } } procs.clear(); }

  return { state, addFolder, addFiles, remove, excludeFile, scan, serve, serveProbe, serveTranscode, serveFrames, serveAudio, servePcm, shutdown, isAllowed, ffmpegPath };
}

module.exports = { createVideoLib, VIDEO_RE, EXTENSIONS, parseProbe };
