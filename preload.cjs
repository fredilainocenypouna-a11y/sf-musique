const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("sf", {
  lib: {
    folders: () => ipcRenderer.invoke("lib:folders"),
    add: () => ipcRenderer.invoke("lib:add"),
    addMusic: () => ipcRenderer.invoke("lib:addMusic"),
    remove: (p) => ipcRenderer.invoke("lib:remove", p),
    scan: () => ipcRenderer.invoke("lib:scan"),
    missing: () => ipcRenderer.invoke("lib:missing"),
    tags: (p) => ipcRenderer.invoke("lib:tags", p),
    open: (p) => ipcRenderer.invoke("lib:open", p)
  },
  vlib: {
    state: () => ipcRenderer.invoke("vlib:state"),
    addFolders: () => ipcRenderer.invoke("vlib:addFolders"),
    addFiles: () => ipcRenderer.invoke("vlib:addFiles"),
    remove: (p) => ipcRenderer.invoke("vlib:remove", p),
    excludeFile: (p) => ipcRenderer.invoke("vlib:excludeFile", p),
    scan: () => ipcRenderer.invoke("vlib:scan")
  },
  pod: {
    fetch: (url) => ipcRenderer.invoke("pod:fetch", url),
    download: (id, url) => ipcRenderer.invoke("pod:download", id, url),
    cancel: (id) => ipcRenderer.invoke("pod:cancel", id),
    remove: (file) => ipcRenderer.invoke("pod:remove", file),
    files: () => ipcRenderer.invoke("pod:files"),
    onProgress: (f) => {
      const h = (e, d) => f(d);
      ipcRenderer.on("pod:progress", h);
      return () => ipcRenderer.removeListener("pod:progress", h);
    }
  },
  downloads: {
    list: () => ipcRenderer.invoke("downloads:list"),
    add: (url, title) => ipcRenderer.invoke("downloads:add", url, title),
    cancel: (id) => ipcRenderer.invoke("downloads:cancel", id),
    remove: (id) => ipcRenderer.invoke("downloads:remove", id),
    open: (id) => ipcRenderer.invoke("downloads:open", id),
    folder: () => ipcRenderer.invoke("downloads:folder"),
    location: () => ipcRenderer.invoke("downloads:location"),
    onUpdate: (f) => { const h = (e, d) => f(d); ipcRenderer.on("downloads:update", h); return () => ipcRenderer.removeListener("downloads:update", h); }
  },
  ytdl: {
    list: () => ipcRenderer.invoke("ytdl:list"),
    start: (url, label) => ipcRenderer.invoke("ytdl:start", url, label),
    cancel: (id) => ipcRenderer.invoke("ytdl:cancel", id),
    remove: (id) => ipcRenderer.invoke("ytdl:remove", id),
    storage: () => ipcRenderer.invoke("ytdl:storage"),
    onUpdate: (f) => {
      const h = (e, d) => f(d);
      ipcRenderer.on("ytdl:update", h);
      return () => ipcRenderer.removeListener("ytdl:update", h);
    }
  },
  updates: {
    info: () => ipcRenderer.invoke("update:info"),
    check: () => ipcRenderer.invoke("update:check"),
    install: () => ipcRenderer.invoke("update:install"),
    openReleases: () => ipcRenderer.invoke("update:openReleases"),
    onStatus: (f) => {
      const h = (e, d) => f(d);
      ipcRenderer.on("update:status", h);
      return () => ipcRenderer.removeListener("update:status", h);
    }
  },
  mini: (on) => ipcRenderer.send("mini", !!on),
  onCmd: (f) => {
    const h = (e, c) => f(c);
    ipcRenderer.on("cmd", h);
    return () => ipcRenderer.removeListener("cmd", h);
  },
  onOpenFile: (f) => {
    const h = (e, p) => f(p);
    ipcRenderer.on("file:open", h);
    return () => ipcRenderer.removeListener("file:open", h);
  }
});
