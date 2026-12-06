// Only the local setup page gets this small bridge; server pages run as in a normal browser.
const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('shipClient', {
    connect: (address) => ipcRenderer.invoke('setup:connect', address),
    recent: () => ipcRenderer.invoke('setup:recent'),
  });
}
