// Bibliothèque musicale locale : dossiers à scanner, liste des fichiers, lecture des informations (ID3…) et diffusion
const { app, dialog, ipcMain, nativeImage } = require("electron");
const fs = require("fs");
const path = require("path");

const AUDIO_RE = /\.(mp3|wav|flac|ogg|oga|opus|m4a|aac|wma|weba)$/i;
const MIME = {
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".flac": "audio/flac", ".ogg": "audio/ogg", ".oga": "audio/ogg",
  ".opus": "audio/ogg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".wma": "audio/x-ms-wma", ".weba": "audio/webm"
};
const WIN = process.platform === "win32";
const norm = (p) => (WIN ? path.resolve(p).toLowerCase() : path.resolve(p));

let folders = [];
// Fichiers ouverts directement (double-clic dans l'explorateur) : autorisés même hors des dossiers scannés
const openedFiles = new Set();
const cfgPath = () => path.join(app.getPath("userData"), "library.json");
function load() {
  try {
    const j = JSON.parse(fs.readFileSync(cfgPath(), "utf8"));
    folders = Array.isArray(j.folders) ? j.folders.filter((x) => typeof x === "string") : [];
  } catch { folders = []; }
}
function save() { try { fs.writeFileSync(cfgPath(), JSON.stringify({ folders })); } catch {} }

const inside = (p, root) => { const n = norm(p), r = norm(root); return n === r || n.startsWith(r + path.sep); };
const isAllowed = (p) => typeof p === "string" && AUDIO_RE.test(p) && (openedFiles.has(norm(p)) || folders.some((f) => inside(p, f)));
function openFile(p) {
  if (typeof p !== "string" || !AUDIO_RE.test(p)) return false;
  try { openedFiles.add(norm(p)); } catch {}
  return true;
}

function addFolder(dir) {
  if (typeof dir !== "string" || !dir) return;
  if (folders.some((f) => inside(dir, f))) return;           // déjà couvert par un dossier parent
  folders = folders.filter((f) => !inside(f, dir));            // remplace les sous-dossiers
  folders.push(path.resolve(dir));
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
    else if (e.isFile() && AUDIO_RE.test(e.name)) {
      try {
        const st = await fs.promises.stat(full);
        out.push({ path: full, size: st.size, mtimeMs: Math.round(st.mtimeMs) });
      } catch {}
    }
  }
}
async function scan() {
  const out = [];
  for (const f of folders) await walk(f, out, 100000);
  return out;
}

async function readTags(p) {
  if (!isAllowed(p)) return null;
  try {
    const mm = await import("music-metadata");
    const meta = await mm.parseFile(p, { duration: true });
    const c = meta.common;
    let cover = null;
    const pic = mm.selectCover(c.picture);
    if (pic) {
      try {
        const img = nativeImage.createFromBuffer(Buffer.from(pic.data));
        if (!img.isEmpty()) {
          const s = img.getSize();
          const k = Math.min(1, 256 / Math.max(s.width, s.height));
          cover = img.resize({ width: Math.max(1, Math.round(s.width * k)), height: Math.max(1, Math.round(s.height * k)) }).toJPEG(82);
        }
      } catch {}
    }
    return {
      title: c.title, artist: c.artist, albumArtist: c.albumartist, album: c.album,
      trackNo: (c.track && c.track.no) || undefined, discNo: (c.disk && c.disk.no) || undefined,
      year: c.year ? String(c.year) : undefined, genre: c.genre && c.genre[0],
      duration: meta.format.duration, cover
    };
  } catch { return {}; }
}

// Diffusion d'un fichier de la bibliothèque (avec lecture partielle pour l'avance rapide)
function serve(req, res) {
  const host = String(req.headers.host || "");
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) { res.writeHead(403); return res.end(); }
  let p = "";
  try { p = new URL(req.url, "http://127.0.0.1").searchParams.get("p") || ""; } catch {}
  if (!isAllowed(p)) { res.writeHead(403); return res.end(); }
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end(); }
    const type = MIME[path.extname(p).toLowerCase()] || "application/octet-stream";
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
    let start = 0, end = st.size - 1, status = 200;
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = parseInt(m[1], 10); if (m[2]) end = Math.min(parseInt(m[2], 10), end); }
      else { start = Math.max(0, st.size - parseInt(m[2], 10)); }
      if (start > end || start >= st.size) { res.writeHead(416, { "Content-Range": "bytes */" + st.size }); return res.end(); }
      status = 206;
    }
    const h = { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": end - start + 1 };
    if (status === 206) h["Content-Range"] = `bytes ${start}-${end}/${st.size}`;
    res.writeHead(status, h);
    const s = fs.createReadStream(p, { start, end });
    s.on("error", () => res.destroy());
    res.on("close", () => s.destroy());
    s.pipe(res);
  });
}

function register(getWin) {
  load();
  ipcMain.handle("lib:folders", () => folders);
  ipcMain.handle("lib:add", async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: "Choisir les dossiers de musique", properties: ["openDirectory", "multiSelections"] });
    if (!r.canceled) r.filePaths.forEach(addFolder);
    return folders;
  });
  ipcMain.handle("lib:addMusic", () => {
    try { const m = app.getPath("music"); if (fs.existsSync(m)) addFolder(m); } catch {}
    return folders;
  });
  ipcMain.handle("lib:remove", (e, p) => { folders = folders.filter((f) => norm(f) !== norm(String(p))); save(); return folders; });
  ipcMain.handle("lib:scan", () => scan());
  // Dossiers introuvables (disque externe débranché, etc.) : leurs titres ne doivent pas être retirés
  ipcMain.handle("lib:missing", () => folders.filter((f) => !fs.existsSync(f)));
  ipcMain.handle("lib:tags", (e, p) => readTags(p));
  ipcMain.handle("lib:open", (e, p) => openFile(p));
}

module.exports = { register, serve, scan, readTags, isAllowed, openFile, _setFolders: (f) => { folders = f; } };
