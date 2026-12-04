"use strict";

/**
 * Intégration au bureau GNU/Linux.
 *
 * Sous GNOME/Nautilus, l'icône d'un fichier dans l'explorateur est celle que le
 * thème d'icônes fournit pour son type MIME — jamais celle de l'application
 * associée. Pour afficher le logo SF Musique sur les fichiers audio et vidéo,
 * on installe donc des icônes de types MIME (audio-mpeg, audio-x-flac, …).
 *
 * Deux jeux d'icônes distincts :
 *   - l'icône d'application (identité de la marque), dans apps/sfmusique.png ;
 *   - le logo des fichiers, dans mimetypes/ (et dans le thème dérivé).
 *
 * Deux emplacements sont alimentés pour les fichiers :
 *   1. ~/.local/share/icons/hicolor/<taille>/mimetypes/<nom>.png
 *   2. ~/.local/share/icons/sfmusique/  (thème dérivé)
 *      Thème qui hérite du thème courant et ne remplace que ces icônes de
 *      types MIME, puis devient le thème actif. Indispensable sous Adwaita :
 *      le thème fournit lui-même audio-x-generic, et GTK préfère toujours
 *      l'icône présente dans le thème actif à celle de hicolor.
 *
 * Règles de sécurité appliquées à l'activation du thème :
 *   - la base du thème dérivé n'est jamais devinée : si elle n'est pas connue,
 *     le thème existant est laissé tel quel et rien n'est activé ;
 *   - un thème que nous n'avons pas posé n'est jamais remplacé : l'activation
 *     n'a lieu qu'au premier réglage, ou pour suivre notre propre thème ;
 *   - restore() remet le thème précédent en place et supprime le thème dérivé.
 *
 * Conséquence assumée (identique à VLC) : tous les fichiers de ces types
 * affichent le logo, pas seulement ceux ouverts par SF Musique. Les fichiers
 * qui contiennent une pochette gardent leur pochette, car la vignette reste
 * prioritaire sur l'icône du type MIME.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const DESKTOP_ID = "sf-musique";
const DESKTOP_FILE = `${DESKTOP_ID}.desktop`;
const ICON_NAME = "sfmusique";
const THEME_NAME = "sfmusique";
const SIZES = [16, 32, 48, 64, 128, 256, 512];
const CATEGORIES = "AudioVideo;Audio;Player;";
const COMMENT =
  "SF Musique 3.0 - centre multimédia : musique, radios, TV, podcasts et vidéos";

// Types associés à l'application.
const MIME_TYPES = [
  "audio/mpeg",
  "audio/mp4",
  "audio/x-wav",
  "audio/flac",
  "audio/ogg",
  "video/mp4",
];

// Noms d'icônes MIME freedesktop (audio/mpeg -> audio-mpeg). audio-x-flac est
// le nom utilisé par plusieurs thèmes pour FLAC, audio-x-generic couvre les
// fichiers audio sans icône spécifique.
const MIME_ICON_NAMES = [
  "audio-mpeg",
  "audio-mp4",
  "audio-x-flac",
  "audio-flac",
  "audio-x-wav",
  "audio-ogg",
  "audio-x-generic",
  "video-mp4",
  "video-x-generic",
];

function dataHome() {
  return process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
}

function configHome() {
  return process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
}

function hicolorDir() {
  return path.join(dataHome(), "icons", "hicolor");
}

function themeDir() {
  return path.join(dataHome(), "icons", THEME_NAME);
}

function applicationsDir() {
  return path.join(dataHome(), "applications");
}

function desktopFilePath() {
  return path.join(applicationsDir(), DESKTOP_FILE);
}

function stateFile() {
  return path.join(configHome(), "sf-musique", "desktop-integration.json");
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), "utf8")) || {};
  } catch (error) {
    return {};
  }
}

function writeState(state) {
  try {
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify(state, null, 2), "utf8");
  } catch (error) {
    // l'empreinte est un confort, pas une condition de fonctionnement
  }
}

function resourcesDir() {
  return process.resourcesPath && fs.existsSync(process.resourcesPath)
    ? process.resourcesPath
    : null;
}

/** Icône d'application (identité de marque), livrée dans resources/linux-app-icon. */
function appIconSourceDir() {
  const packaged = resourcesDir() && path.join(resourcesDir(), "linux-app-icon");
  if (packaged && fs.existsSync(packaged)) return packaged;
  return path.join(__dirname, "build", "icons", "app");
}

/** Logo des fichiers, livré dans resources/linux-icons. */
function fileIconSourceDir() {
  const packaged = resourcesDir() && path.join(resourcesDir(), "linux-icons");
  if (packaged && fs.existsSync(packaged)) return packaged;
  return path.join(__dirname, "build", "icons", "sfmusique");
}

function run(command, args) {
  try {
    execFileSync(command, args, { stdio: "ignore", timeout: 5000 });
    return true;
  } catch (error) {
    return false;
  }
}

function copyIcon(source, destination) {
  try {
    if (fs.statSync(source).size === fs.statSync(destination).size) return false;
  } catch (error) {
    // destination absente : on copie
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
  return true;
}

function sizesIn(directory) {
  if (!fs.existsSync(directory)) return [];
  return SIZES.filter((size) =>
    fs.existsSync(path.join(directory, `sfmusique_${size}x${size}.png`)),
  );
}

function ensureHicolorIcons() {
  let changed = 0;

  const appDir = appIconSourceDir();
  for (const size of sizesIn(appDir)) {
    const source = path.join(appDir, `sfmusique_${size}x${size}.png`);
    const destination = path.join(hicolorDir(), `${size}x${size}`, "apps", `${ICON_NAME}.png`);
    if (copyIcon(source, destination)) changed += 1;
  }

  const fileDir = fileIconSourceDir();
  for (const size of sizesIn(fileDir)) {
    const source = path.join(fileDir, `sfmusique_${size}x${size}.png`);
    const base = path.join(hicolorDir(), `${size}x${size}`);
    for (const name of MIME_ICON_NAMES) {
      if (copyIcon(source, path.join(base, "mimetypes", `${name}.png`))) changed += 1;
    }
  }

  return changed;
}

function themeIndex(base) {
  const sizes = sizesIn(fileIconSourceDir());
  const directories = sizes.map((size) => `${size}x${size}/mimetypes`).join(",");
  const sections = sizes
    .map(
      (size) =>
        `\n[${size}x${size}/mimetypes]\nSize=${size}\nContext=MimeTypes\nType=Fixed`,
    )
    .join("\n");

  return (
    [
      "[Icon Theme]",
      "Name=SF Musique",
      `Comment=${base} avec le logo SF Musique pour les fichiers audio et vidéo`,
      `Inherits=${base}`,
      `Directories=${directories}`,
    ].join("\n") +
    "\n" +
    sections +
    "\n"
  );
}

/**
 * Écrit (ou met à jour) le thème dérivé pour la base fournie.
 * Ne fait rien si la base est absente, vide ou égale à notre propre thème :
 * on ne devine jamais une base.
 */
function ensureTheme(base) {
  if (!base || base === THEME_NAME) return 0;

  const fileDir = fileIconSourceDir();
  const sizes = sizesIn(fileDir);
  if (sizes.length === 0) return 0;

  let changed = 0;
  for (const size of sizes) {
    const source = path.join(fileDir, `sfmusique_${size}x${size}.png`);
    for (const name of MIME_ICON_NAMES) {
      const destination = path.join(themeDir(), `${size}x${size}`, "mimetypes", `${name}.png`);
      if (copyIcon(source, destination)) changed += 1;
    }
  }

  const indexFile = path.join(themeDir(), "index.theme");
  const content = themeIndex(base);
  let previous = "";
  try {
    previous = fs.readFileSync(indexFile, "utf8");
  } catch (error) {
    previous = "";
  }
  if (previous !== content) {
    fs.mkdirSync(themeDir(), { recursive: true });
    fs.writeFileSync(indexFile, content, "utf8");
    changed += 1;
  }
  return changed;
}

function themeBaseFromIndex() {
  try {
    const content = fs.readFileSync(path.join(themeDir(), "index.theme"), "utf8");
    const match = content.match(/^Inherits=(.+)$/m);
    const base = match ? match[1].trim() : "";
    return base && base !== THEME_NAME ? base : "";
  } catch (error) {
    return "";
  }
}

function currentIconTheme() {
  try {
    return execFileSync(
      "gsettings",
      ["get", "org.gnome.desktop.interface", "icon-theme"],
      { encoding: "utf8", timeout: 5000 },
    )
      .trim()
      .replace(/^'(.*)'$/, "$1");
  } catch (error) {
    return null;
  }
}

function setIconTheme(name) {
  return run("gsettings", ["set", "org.gnome.desktop.interface", "icon-theme", name]);
}

/**
 * Active le thème dérivé, sans jamais écraser un thème que nous n'avons pas posé.
 * @returns {{state: object, changed: boolean}}
 */
function syncIconTheme(state) {
  const current = currentIconTheme();
  if (!current) return { state, changed: false };

  const next = { ...state };
  let changed = false;

  // L'utilisateur a demandé une restauration : on ne réactive plus le thème.
  if (state.optedOut === true && current !== THEME_NAME) {
    return { state: next, changed };
  }

  if (current === THEME_NAME) {
    // Notre thème est actif : on le reconstruit uniquement avec une base connue,
    // lue dans l'état puis, à défaut, dans l'index.theme existant. On ne
    // s'attribue pas un thème que nous n'avons pas posé : sans trace d'activation
    // ni thème précédent enregistré, on ne revendique rien.
    const base = state.iconThemeBase || themeBaseFromIndex();
    if (base && base !== THEME_NAME) {
      if (ensureTheme(base) > 0) changed = true;
      next.iconThemeBase = base;
      if (state.themeActivated === true || state.previousIconTheme) {
        next.themeActivated = true;
      }
    }
    return { state: next, changed };
  }

  const previouslyOurs = state.themeActivated === true;

  if (previouslyOurs) {
    // L'utilisateur (ou restore) a choisi un autre thème : on n'y touche pas.
    if (current === state.previousIconTheme) {
      next.themeActivated = false;
      next.iconThemeBase = "";
    }
    return { state: next, changed };
  }

  // Premier réglage : on enregistre le thème de l'utilisateur avant de le dériver.
  if (ensureTheme(current) > 0) changed = true;
  if (setIconTheme(THEME_NAME)) {
    next.previousIconTheme = current;
    next.iconThemeBase = current;
    next.themeActivated = true;
    changed = true;
  }
  return { state: next, changed };
}

function desktopEntry(execPath) {
  return (
    [
      "[Desktop Entry]",
      "Name=SF Musique",
      "GenericName=Lecteur multimédia",
      `Comment=${COMMENT}`,
      `Exec="${execPath}" %U`,
      "Terminal=false",
      "Type=Application",
      `Icon=${ICON_NAME}`,
      "StartupWMClass=SF Musique",
      `MimeType=${MIME_TYPES.join(";")};`,
      `Categories=${CATEGORIES}`,
      "Keywords=musique;music;audio;vidéo;video;radio;podcast;",
      "",
    ].join("\n")
  );
}

function ensureDesktopFile(execPath) {
  const file = desktopFilePath();
  const content = desktopEntry(execPath);
  try {
    if (fs.readFileSync(file, "utf8") === content) return false;
  } catch (error) {
    // fichier absent ou illisible : on le réécrit
  }
  fs.mkdirSync(applicationsDir(), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
  return true;
}

function ensureDefaults() {
  let changed = 0;
  for (const type of MIME_TYPES) {
    let current = "";
    try {
      current = execFileSync("xdg-mime", ["query", "default", type], {
        encoding: "utf8",
        timeout: 5000,
      }).trim();
    } catch (error) {
      current = "";
    }
    if (current === DESKTOP_FILE) continue;
    if (run("xdg-mime", ["default", DESKTOP_FILE, type])) changed += 1;
  }
  return changed;
}

function refreshCaches() {
  run("gtk-update-icon-cache", ["-f", "-t", hicolorDir()]);
  if (fs.existsSync(path.join(themeDir(), "index.theme"))) {
    run("gtk-update-icon-cache", ["-f", "-t", themeDir()]);
  }
  run("update-desktop-database", [applicationsDir()]);
}

/**
 * Installe (ou répare) l'intégration au bureau.
 * @param {{ version?: string, force?: boolean, execPath?: string }} options
 * @returns {boolean} vrai si quelque chose a été écrit.
 */
function install(options = {}) {
  if (process.platform !== "linux") return false;

  const version = options.version || "";
  const execPath = options.execPath || process.execPath;
  let state = readState();

  if (!options.force && state.version === version && fs.existsSync(desktopFilePath())) {
    return false;
  }

  let changed = ensureHicolorIcons() > 0;
  changed = ensureDesktopFile(execPath) || changed;
  if (ensureDefaults() > 0) changed = true;

  const theme = syncIconTheme(state);
  state = theme.state;
  if (theme.changed) changed = true;

  refreshCaches();
  writeState({ ...state, version, updatedAt: new Date().toISOString() });

  return changed;
}

/**
 * Remet le thème d'icônes précédent et supprime le thème dérivé.
 * Ne touche à rien si notre thème n'est pas le thème actif.
 * @returns {boolean} vrai si le thème a été restauré.
 */
function restore() {
  if (process.platform !== "linux") return false;

  const state = readState();
  const current = currentIconTheme();
  let restored = false;

  const previous =
    typeof state.previousIconTheme === "string" && state.previousIconTheme !== THEME_NAME
      ? state.previousIconTheme
      : "";

  if (current === THEME_NAME) {
    // Impossible de restaurer sans connaître le thème précédent : on laisse
    // tout en place plutôt que de laisser le bureau pointer sur un thème absent.
    if (!previous) return false;
    restored = setIconTheme(previous);
    if (!restored) return false;
  }

  try {
    fs.rmSync(themeDir(), { recursive: true, force: true });
  } catch (error) {
    // thème déjà absent
  }

  // optedOut : la restauration ne doit pas être annulée au prochain démarrage.
  writeState({
    ...state,
    themeActivated: false,
    iconThemeBase: "",
    optedOut: true,
    updatedAt: new Date().toISOString(),
  });
  refreshCaches();

  return restored;
}

module.exports = {
  DESKTOP_FILE,
  ICON_NAME,
  MIME_ICON_NAMES,
  MIME_TYPES,
  THEME_NAME,
  install,
  restore,
};
