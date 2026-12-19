const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('panel', {
  call: (op, data) => ipcRenderer.invoke('command-panel', op, data),
  listen: callback => ipcRenderer.on('update', (_, data) => callback(data)),
});
