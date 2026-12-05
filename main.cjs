const { app, BrowserWindow, Menu, session, shell, Tray, nativeImage, globalShortcut, ipcMain } = require("electron");
const path = require("path");
const http = require("http");
const fs = require("fs");
const library = require("./library.cjs");
const videolib = require("./videolib.cjs");
const podcasts = require("./podcasts.cjs");
const downloads = require("./downloads.cjs");
const youtubeDownloads = require("./youtube-download.cjs");

// Mises à jour via GitHub Releases. Chargé souplement : une installation locale
// sans le module ne doit pas empêcher l'application de démarrer.
let autoUpdater = null;
try { ({ autoUpdater } = require("electron-updater")); } catch (e) { autoUpdater = null; }

const RELEASES_URL = "https://github.com/fredilainocenypouna-a11y/sf-musique/releases/latest";

let tray, win;
const AUDIO_RE = /\.(mp3|wav|flac|ogg|oga|opus|m4a|aac|wma|weba)$/i;
const pendingOpenFiles = [];
function collectAudioFiles(argv) {
  const out = [];
  for (const a of (argv || [])) {
    if (typeof a === "string" && !a.startsWith("-") && AUDIO_RE.test(a)) out.push(a);
  }
  return out;
}
function sendOpenFile(p) {
  if (!win || win.isDestroyed()) { pendingOpenFiles.push(p); return; }
  win.webContents.send("file:open", p);
}
// Ne pas désactiver globalement l’accélération matérielle : cela peut rendre certains
// décodeurs vidéo indisponibles sur Windows. Les problèmes d’affichage doivent être
// traités au niveau du lecteur, sans désactiver le pipeline média de Chromium.
// Les touches multimédia sont gérées ici (évite le double déclenchement avec Chromium)
app.commandLine.appendSwitch("disable-features", "HardwareMediaKeyHandling,MediaSessionService");
const DIST = path.join(__dirname, "dist");
const APP_ICON = path.join(__dirname, "build", process.platform === "win32" ? "icon.ico" : "icon.png");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json"
};

// Petit serveur local : YouTube exige une vraie origine http (pas file://) pour ses lecteurs intégrés.
function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      if ((req.url || "").startsWith("/__file")) return library.serve(req, res); // fichiers de la bibliothèque
      if ((req.url || "").startsWith("/__video")) return videolib.serve(req, res);
      if ((req.url || "").startsWith("/__probe")) return videolib.serveProbe(req, res); // durée et codecs (FFmpeg)
      if ((req.url || "").startsWith("/__frames")) return videolib.serveFrames(req, res); // images décodées par FFmpeg
      if ((req.url || "").startsWith("/__pcm")) return videolib.servePcm(req, res); // audio brut (Web Audio)
      if ((req.url || "").startsWith("/__audio")) return videolib.serveAudio(req, res); // audio seul
      if ((req.url || "").startsWith("/__transcode")) return videolib.serveTranscode(req, res); // conversion à la volée (secours) // vidéos locales (lecture par morceaux)
      if ((req.url || "").startsWith("/__pod")) return podcasts.serve(req, res); // épisodes de podcasts téléchargés
      let p = decodeURIComponent((req.url || "/").split("?")[0]);
      let f = path.normalize(path.join(DIST, p));
      if (!f.startsWith(DIST)) { res.writeHead(403); return res.end(); }
      if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, "index.html");
      res.writeHead(200, { "Content-Type": TYPES[path.extname(f).toLowerCase()] || "application/octet-stream" });
      fs.createReadStream(f).pipe(res);
    });
    // Port FIXE : le stockage (clés API, favoris, playlists, hors-ligne) est lié à l'adresse
    // http://127.0.0.1:PORT. Avec un port aléatoire, tout était perdu à chaque démarrage.
    const PORT = 38417;
    srv.once("error", (err) => {
      if (err && err.code === "EADDRINUSE") {
        // Port déjà pris par un autre programme : on prend un port libre (données non conservées cette fois)
        srv.listen(0, "127.0.0.1", () => resolve(srv.address().port));
      }
    });
    srv.listen(PORT, "127.0.0.1", () => resolve(srv.address().port));
  });
}

// L'AppImage sait se remplacer elle-même (electron-updater) grâce au fichier
// latest-linux.yml publié à côté des paquets. Un .deb installé par apt exige les
// droits root : l'application propose alors la page de téléchargement.
function updatesSupported() {
  return !!autoUpdater && app.isPackaged && process.platform === "linux" && !!process.env.APPIMAGE;
}

function updatesReason() {
  if (!autoUpdater) return "module";
  if (!app.isPackaged) return "dev";
  if (process.platform !== "linux") return process.platform;
  if (!process.env.APPIMAGE) return "deb";
  return "ok";
}

let lastUpdateStatus = null;

function setupUpdates(win) {
  const send = (s) => {
    lastUpdateStatus = s;
    if (win && !win.isDestroyed()) win.webContents.send("update:status", s);
  };
  if (autoUpdater) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on("checking-for-update", () => send({ state: "checking" }));
    autoUpdater.on("update-available", (i) => send({ state: "available", version: (i && i.version) || "" }));
    autoUpdater.on("update-not-available", () => send({ state: "current" }));
    autoUpdater.on("download-progress", (p) => send({ state: "downloading", percent: Math.round((p && p.percent) || 0) }));
    autoUpdater.on("update-downloaded", (i) => send({ state: "ready", version: (i && i.version) || "" }));
    autoUpdater.on("error", (e) => send({ state: "error", message: String((e && e.message) || e) }));
  }

  ipcMain.handle("update:info", () => ({
    version: app.getVersion(),
    supported: updatesSupported(),
    reason: updatesReason(),
    platform: process.platform,
    status: lastUpdateStatus,
  }));
  ipcMain.handle("update:check", async () => {
    if (!updatesSupported()) return { ok: false, reason: updatesReason() };
    try {
      await autoUpdater.checkForUpdates();
      return { ok: true };
    } catch (e) {
      const message = String((e && e.message) || e);
      send({ state: "error", message });
      return { ok: false, message };
    }
  });
  ipcMain.handle("update:install", () => {
    if (updatesSupported()) autoUpdater.quitAndInstall(false, true);
  });
  ipcMain.handle("update:openReleases", () => shell.openExternal(RELEASES_URL));

  // Vérification silencieuse au démarrage, une fois l'interface chargée.
  if (updatesSupported()) {
    setTimeout(() => { if (win && !win.isDestroyed()) autoUpdater.checkForUpdates().catch(() => {}); }, 10000);
  }
}

async function createWindow() {
  const port = await startServer();

  // Autorisations CORS. Electron n'accepte qu'UN SEUL gestionnaire onHeadersReceived : tout est regroupé ici.
  //  - Jamendo et LRCLIB : lecture/égaliseur et paroles.
  //  - Télévision (flux HLS) : les serveurs de chaînes n'envoient presque jamais l'autorisation. On l'ajoute
  //    uniquement aux requêtes XHR/fetch et média (égaliseur / visualiseur) faites par l'application elle-même (jamais aux autres sites ni aux lecteurs intégrés).
  const LOCAL_ORIGIN = `http://127.0.0.1:${port}`;
  const OPEN_HOSTS = /^https?:\/\/(?:[^/]*\.)?(?:jamendo\.com|newjamendo\.com)\/|^https?:\/\/lrclib\.net\//i;
  session.defaultSession.webRequest.onHeadersReceived(
    { urls: ["http://*/*", "https://*/*"] },
    (d, cb) => {
      // Fichiers locaux (vidéos, audio, images servis par l'application) : même origine, on ne touche surtout pas aux en-têtes
      // (réécrire la réponse d'un média peut en altérer le statut 206 et faire échouer la lecture).
      if (d.url.startsWith(LOCAL_ORIGIN)) return cb({});
      const fromApp = typeof d.referrer === "string" && d.referrer.startsWith(LOCAL_ORIGIN);
      if (!OPEN_HOSTS.test(d.url) && !((d.resourceType === "xhr" || d.resourceType === "media") && fromApp)) return cb({});
      const h = d.responseHeaders || {};
      for (const k of Object.keys(h)) if (k.toLowerCase() === "access-control-allow-origin") delete h[k];
      h["Access-Control-Allow-Origin"] = ["*"];
      cb({ responseHeaders: h });
    }
  );
  // YouTube : Referer valide pour les lecteurs intégrés (évite l'erreur 153)
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ["*://www.youtube.com/embed/*", "*://www.youtube-nocookie.com/embed/*"] },
    (d, cb) => { d.requestHeaders["Referer"] = "https://sf-musique.app/"; cb({ requestHeaders: d.requestHeaders }); }
  );

  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 900, minHeight: 600,
    backgroundColor: "#040D21", title: "SF Musique",
    icon: APP_ICON,
    webPreferences: { contextIsolation: true, nodeIntegration: false, autoplayPolicy: "no-user-gesture-required", preload: path.join(__dirname, "preload.cjs") }
  });
  library.register(() => win);
  videolib.register(() => win);
  podcasts.register();
  downloads.register(() => win);
  youtubeDownloads.register(() => win);
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
  win.loadURL("http://127.0.0.1:" + port + "/");
  setupUpdates(win);

  // Mini-lecteur flottant
  let saved = null;
  ipcMain.on("mini", (e, on) => {
    if (on) {
      if (!saved) saved = win.getBounds();
      win.setMinimumSize(520, 96);
      win.setSize(600, 104);
      win.setAlwaysOnTop(true);
    } else {
      win.setAlwaysOnTop(false);
      win.setMinimumSize(900, 600);
      if (saved) win.setBounds(saved); else win.setSize(1280, 800);
      saved = null;
    }
  });

  // Touches multimédia du clavier
  const send = (c) => () => { if (win && !win.isDestroyed()) win.webContents.send("cmd", c); };
  try {
    globalShortcut.register("MediaPlayPause", send("toggle"));
    globalShortcut.register("MediaNextTrack", send("next"));
    globalShortcut.register("MediaPreviousTrack", send("prev"));
  } catch (e) {}

  try {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "build", "icon.png")).resize({ width: 16, height: 16 }));
    tray.setToolTip("SF Musique");
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "Afficher SF Musique", click: () => { win.show(); win.focus(); } },
      { type: "separator" },
      { label: "Lecture / Pause", click: send("toggle") },
      { label: "Précédent", click: send("prev") },
      { label: "Suivant", click: send("next") },
      { type: "separator" },
      { label: "Quitter", click: () => app.quit() }
    ]));
    tray.on("click", () => { win.show(); win.focus(); });
  } catch (e) {}
}

const lock = app.requestSingleInstanceLock();
if (!lock) app.quit();
else {
  app.on("second-instance", (e, argv) => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      collectAudioFiles(argv).forEach(sendOpenFile);
    }
  });
  app.on("open-file", (e, p) => { e.preventDefault(); sendOpenFile(p); });
app.whenReady().then(async () => {
  // Retour arrière explicite : remet le thème d'icônes précédent puis quitte.
  if (process.platform === "linux" && process.argv.includes("--restore-icon-theme")) {
    try {
      require("./linux-integration.cjs").restore();
    } catch (error) {
      console.warn("Restauration du thème impossible :", error && error.message);
    }
    app.quit();
    return;
  }
  await createWindow();
  // Icône, fichier .desktop et associations de types MIME (Linux uniquement).
  // Sans privilèges, idempotent ; une erreur ici ne doit pas bloquer le démarrage.
  if (process.platform === "linux" && app.isPackaged) {
    try {
      require("./linux-integration.cjs").install({ version: app.getVersion() });
    } catch (error) {
      console.warn("Intégration au bureau indisponible :", error && error.message);
    }
  }
  // Fichiers passés en argument au démarrage (Windows/Linux) ou en attente (macOS)
  collectAudioFiles(process.argv).forEach(sendOpenFile);
  while (pendingOpenFiles.length) sendOpenFile(pendingOpenFiles.shift());
  // Vider la file quand le renderer est prêt
  if (win && !win.isDestroyed()) {
    win.webContents.on("did-finish-load", () => {
      while (pendingOpenFiles.length) sendOpenFile(pendingOpenFiles.shift());
    });
  }
});
  app.on("window-all-closed", () => app.quit());
  app.on("will-quit", () => { globalShortcut.unregisterAll(); videolib.shutdown(); });
}
