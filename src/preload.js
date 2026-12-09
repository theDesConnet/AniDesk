const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('titleBarAPI', {
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close'),
});

contextBridge.exposeInMainWorld('analytics', {
  trackEvent: (eventName) => ipcRenderer.invoke("analytics:trackEvent", eventName)
});

contextBridge.exposeInMainWorld('winApi', {
  openLink: (link) => ipcRenderer.invoke('winApi:openLink', link),
});

contextBridge.exposeInMainWorld('mediaParser', {
  kodik: (url) => ipcRenderer.invoke('mediaParser:kodik', url),
  sibnet: (url) => ipcRenderer.invoke('mediaParser:sibnet', url),
  libria: (url) => ipcRenderer.invoke('mediaParser:libria', url),
});

contextBridge.exposeInMainWorld('elecWindow', {
  getSize: () => ipcRenderer.invoke('window:getSize'),
  exitFullscreen: () => ipcRenderer.invoke('window:leaveFullScreen'),
  enterFullscreen: () => ipcRenderer.invoke('window:enterFullScreen'),
});

contextBridge.exposeInMainWorld('anixartBridge', {
  logRequests: process.argv.includes('--anidesk-log-api'),
  request: (host, token, group, method, args) =>
    ipcRenderer.invoke('anixart:request', host, token, group, method, args),
});

contextBridge.exposeInMainWorld('prc', {
  getVersions: () => ipcRenderer.invoke('prc:getVersions'),
});

contextBridge.exposeInMainWorld('discordRPC', {
  setActivity: (activity) => ipcRenderer.invoke('discordRPC:setActivity', activity),
});

contextBridge.exposeInMainWorld('settings', {
  getAll: () => ipcRenderer.invoke('settings:getAll'),
  get: (key) => ipcRenderer.invoke('settings:get', key),
  set: (key, value) => ipcRenderer.invoke('settings:set', key, value),
});
