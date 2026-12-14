const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('scholarDesktop', {
  downloadDeepModel: async (report) => {
    const handler = (_event, percent) => report(percent);
    ipcRenderer.on('scholardraft:deep-progress', handler);
    try { return await ipcRenderer.invoke('scholardraft:deep-download'); }
    finally { ipcRenderer.removeListener('scholardraft:deep-progress', handler); }
  },
  cancelDeepModel: () => ipcRenderer.send('scholardraft:deep-cancel'),
  getAppInfo: () => ipcRenderer.invoke('scholardraft:get-app-info'),
  savePaper: (payload) => ipcRenderer.invoke('scholardraft:save-paper', payload),
  openPaper: () => ipcRenderer.invoke('scholardraft:open-paper'),
  saveDocx: (payload) => ipcRenderer.invoke('scholardraft:save-docx', payload),
  exportPdf: (payload) => ipcRenderer.invoke('scholardraft:export-pdf', payload),
  openDocsFolder: () => ipcRenderer.invoke('scholardraft:open-docs-folder'),
  saveRecovery: (payload) => ipcRenderer.invoke('scholardraft:save-recovery', payload),
  saveRecoverySync: (payload) => ipcRenderer.sendSync('scholardraft:save-recovery-sync', payload),
  loadRecovery: () => ipcRenderer.invoke('scholardraft:load-recovery'),
  clearRecovery: () => ipcRenderer.invoke('scholardraft:clear-recovery'),
  openExternalUrl: (url) => ipcRenderer.invoke('scholardraft:open-external-url', url),
  checkForUpdates: () => ipcRenderer.invoke('scholardraft:check-updates'),
  downloadUpdate: () => ipcRenderer.invoke('scholardraft:download-update'),
  installUpdate: () => ipcRenderer.invoke('scholardraft:install-update'),
  onMenuCommand: (channel, handler) => {
    const allowed = [
      'scholardraft:menu-new',
      'scholardraft:menu-recent',
      'scholardraft:menu-open',
      'scholardraft:menu-save',
      'scholardraft:menu-save-as',
      'scholardraft:menu-export-docx',
      'scholardraft:menu-export-pdf',
      'scholardraft:menu-zoom-in',
      'scholardraft:menu-zoom-out',
      'scholardraft:menu-zoom-reset',
      'scholardraft:menu-view-mode',
      'scholardraft:menu-toggle-sidebar',
      'scholardraft:opened-external-file',
      'scholardraft:update-status',
    ];
    if (!allowed.includes(channel)) return () => {};
    const listener = (_event, data) => handler(data);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});
