const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('scholarDesktop', {
  getAppInfo: () => ipcRenderer.invoke('scholardraft:get-app-info'),
  savePaper: (payload) => ipcRenderer.invoke('scholardraft:save-paper', payload),
  openPaper: () => ipcRenderer.invoke('scholardraft:open-paper'),
  saveDocx: (payload) => ipcRenderer.invoke('scholardraft:save-docx', payload),
  exportPdf: (payload) => ipcRenderer.invoke('scholardraft:export-pdf', payload),
  openDocsFolder: () => ipcRenderer.invoke('scholardraft:open-docs-folder'),
  onMenuCommand: (channel, handler) => {
    const allowed = [
      'scholardraft:menu-open',
      'scholardraft:menu-save',
      'scholardraft:menu-save-as',
      'scholardraft:menu-export-docx',
      'scholardraft:menu-export-pdf',
      'scholardraft:opened-external-file',
    ];
    if (!allowed.includes(channel)) return () => {};
    const listener = (_event, data) => handler(data);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});
