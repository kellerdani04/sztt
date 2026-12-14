'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('native', {
  isElectron: true,
  openFile: (kind) => ipcRenderer.invoke('file:open', kind),
  readFile: (p) => ipcRenderer.invoke('file:read', p),
  saveFile: (p, text, suggest) => ipcRenderer.invoke('file:save', { path: p, text, suggest }),
  exportFile: (o) => ipcRenderer.invoke('file:export', o),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (s) => ipcRenderer.invoke('settings:set', s),
  aiStatus: () => ipcRenderer.invoke('ai:status'),
  aiComplete: (system, user, kind) => ipcRenderer.invoke('ai:complete', { system, user, kind }),
  nlpParse: (text, lang) => ipcRenderer.invoke('nlp:parse', { text, lang }),
  onNlpProgress: (cb) => { ipcRenderer.removeAllListeners('nlp:progress'); ipcRenderer.on('nlp:progress', (_e, p) => cb(p)); },
  nlpStatus: () => ipcRenderer.invoke('nlp:status'),
  nlpWarm: (lang) => ipcRenderer.invoke('nlp:warm', lang),
  onTheme: (cb) => ipcRenderer.on('theme', (_e, dark) => cb(dark)),
  setTheme: (t) => ipcRenderer.invoke('theme:set', t),
  setDirty: (v) => ipcRenderer.send('dirty', v),
  appInfo: () => ipcRenderer.invoke('app:info'),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd, arg) => cb(cmd, arg))
});
