// Bibliothèque vidéo : liaison entre l'écran de l'application et le cœur (videolib-core.cjs).
const { app, dialog, ipcMain } = require("electron");
const path = require("path");
const { createVideoLib, EXTENSIONS } = require("./videolib-core.cjs");

let lib = null;
const get = () => (lib ||= createVideoLib({ configFile: path.join(app.getPath("userData"), "videolib.json") }));

function register(getWin) {
  ipcMain.handle("vlib:state", () => get().state());
  ipcMain.handle("vlib:addFolders", async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: "Choisir les dossiers de vidéos", properties: ["openDirectory", "multiSelections"] });
    if (!r.canceled) r.filePaths.forEach((d) => get().addFolder(d));
    return { canceled: r.canceled, state: get().state() };
  });
  ipcMain.handle("vlib:addFiles", async () => {
    const r = await dialog.showOpenDialog(getWin(), {
      title: "Choisir des vidéos",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Vidéos", extensions: EXTENSIONS }, { name: "Tous les fichiers", extensions: ["*"] }]
    });
    const added = r.canceled ? 0 : get().addFiles(r.filePaths);
    return { canceled: r.canceled, added, state: get().state() };
  });
  ipcMain.handle("vlib:remove", (e, p) => { get().remove(p); return get().state(); });
  ipcMain.handle("vlib:excludeFile", (e, p) => { get().excludeFile(p); return get().state(); });
  ipcMain.handle("vlib:scan", () => get().scan());
}

module.exports = {
  register,
  /** Ajoute un fichier isolé à la vidéothèque (utilisé par les téléchargements YouTube). */
  addFiles: (list) => get().addFiles(list),
  serve: (req, res) => get().serve(req, res),
  serveProbe: (req, res) => get().serveProbe(req, res),
  serveTranscode: (req, res) => get().serveTranscode(req, res),
  serveFrames: (req, res) => get().serveFrames(req, res),
  serveAudio: (req, res) => get().serveAudio(req, res),
  servePcm: (req, res) => get().servePcm(req, res),
  shutdown: () => { if (lib) lib.shutdown(); }
};
