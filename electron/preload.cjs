const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('coopDesktop', {
  getVersion: () => ipcRenderer.invoke('app:get-version'),
  checkForUpdates: () => ipcRenderer.invoke('app:check-updates'),
});
