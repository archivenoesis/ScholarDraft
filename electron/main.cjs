const { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { enableSpelling } = require('./spelling.cjs');
const platforms = require('./desktop-assets.json');

const RELEASES_URL = 'https://github.com/archivenoesis/ScholarDraft/releases/latest';

let mainWindow = null;
require('./deep-model.cjs').enableModelDownload(ipcMain, () => mainWindow);
let pendingOpenFilePath = null;
let autoUpdaterInstance = null;
let manualUpdateCheck = false;
let checking = false;
let latestStatus = null;

function sendUpdateStatus(payload) {
  latestStatus = payload;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('scholardraft:update-status', {
      releaseUrl: RELEASES_URL,
      ...payload,
    });
  }
}

function compareSemver(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function getAutoUpdater() {
  if (autoUpdaterInstance) return autoUpdaterInstance;
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = false;
    // Optional model assets are published as non-app prereleases.
    autoUpdater.allowPrerelease = false;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      if (manualUpdateCheck) {
        sendUpdateStatus({ state: 'checking' });
      }
    });

    autoUpdater.on('update-available', (info) => {
      manualUpdateCheck = false;
      sendUpdateStatus({
        state: 'available',
        version: info?.version || 'newer',
      });
    });

    autoUpdater.on('update-not-available', async () => {
      if (!manualUpdateCheck) return;
      manualUpdateCheck = false;
      try {
        const res = await fetch(
          'https://api.github.com/repos/archivenoesis/ScholarDraft/releases/latest',
          {
            signal: AbortSignal.timeout(10000),
            headers: {
              Accept: 'application/vnd.github+json',
              'User-Agent': 'ScholarDraft',
            },
          }
        );
        if (res.ok) {
          const data = await res.json();
          const tag = String(data?.tag_name || '').replace(/^v/i, '');
          const platform = platforms[{ win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform]];
          const uploaded = new Set(data.assets?.filter(a => a.state === 'uploaded' && a.size > 0).map(a => a.name));
          // A newer tag may only have installers for other operating systems.
          const ready = platform && Object.values(platform.files).every(names => names.some(n => uploaded.has(n)));
          if (ready && !data.prerelease && /^\d+\.\d+\.\d+$/.test(tag) && compareSemver(tag, app.getVersion()) > 0) {
            sendUpdateStatus({
              state: 'error',
              message: `ScholarDraft v${tag} is released on GitHub (updater feed lists v${app.getVersion()}). Click Releases to download directly.`,
              releaseUrl: data?.html_url || RELEASES_URL,
            });
            return;
          }
        }
      } catch {
        // Ignore fallback check errors
      }
      sendUpdateStatus({
        state: 'not-available',
        version: app.getVersion(),
      });
    });

    autoUpdater.on('download-progress', (progress) => {
      sendUpdateStatus({
        state: 'downloading',
        percent: Math.round(progress?.percent || 0),
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      sendUpdateStatus({
        state: 'downloaded',
        version: info?.version || 'latest',
      });
    });

    autoUpdater.on('error', (err) => {
      if (manualUpdateCheck) {
        manualUpdateCheck = false;
        sendUpdateStatus({
          state: 'error',
          message: String(err?.message || 'Unable to check for updates automatically.'),
        });
      }
    });

    autoUpdaterInstance = autoUpdater;
    return autoUpdaterInstance;
  } catch {
    return null;
  }
}

async function triggerUpdateCheck(isManual = false) {
  // A dismissed download can be reopened from Home, File or Help. Never
  // replace a staged installer or an active download with a second check.
  if (['downloading', 'downloaded'].includes(latestStatus?.state)) {
    if (isManual) sendUpdateStatus(latestStatus);
    return { started: true };
  }
  if (!isManual && (checking || latestStatus)) return { started: false };
  if (!app.isPackaged) {
    if (isManual) {
      sendUpdateStatus({
        state: 'error',
        message: 'Auto-updater runs in installed desktop builds. Use Releases page to view latest builds.',
      });
    }
    return { started: false, packaged: false };
  }

  const updater = getAutoUpdater();
  if (!updater) {
    if (isManual) {
      sendUpdateStatus({
        state: 'error',
        message: 'Updater module unavailable. Download directly from GitHub Releases.',
      });
    }
    return { started: false };
  }

  if (isManual) {
    manualUpdateCheck = true;
    sendUpdateStatus({ state: 'checking' });
  }
  if (checking) return { started: true };
  checking = true;
  try {
    const result = await updater.checkForUpdates();
    if (!result && manualUpdateCheck) {
      manualUpdateCheck = false;
      sendUpdateStatus({ state: 'error', message: 'Automatic updates are unavailable for this installation. Download the latest installer from Releases.' });
      return { started: false };
    }
    return { started: true };
  } catch (err) {
    if (manualUpdateCheck) {
      manualUpdateCheck = false;
      sendUpdateStatus({
        state: 'error',
        message: String(err?.message || 'Could not reach GitHub Releases.'),
      });
    }
    return { started: false, error: String(err?.message || err) };
  } finally {
    checking = false;
  }
}

function getScholarDocsDir() {
  const docs = app.getPath('documents');
  const dir = path.join(docs, 'ScholarDraft');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getRecoveryTargets() {
  const userDataDir = app.getPath('userData');
  const targets = [
    {
      dir: userDataDir,
      main: path.join(userDataDir, 'scholardraft-recovery.json'),
      bak: path.join(userDataDir, 'scholardraft-recovery.json.bak'),
      tmp: path.join(userDataDir, 'scholardraft-recovery.json.tmp'),
    },
  ];
  try {
    const vaultDir = path.join(getScholarDocsDir(), '.scholardraft-vault');
    targets.push({
      dir: vaultDir,
      main: path.join(vaultDir, 'library-backup.json'),
      bak: path.join(vaultDir, 'library-backup.json.bak'),
      tmp: path.join(vaultDir, 'library-backup.json.tmp'),
    });
  } catch {
    // Ignore if Documents folder is temporarily unavailable
  }
  return targets;
}

function writeAtomicToTarget(target, payloadStr) {
  if (!fs.existsSync(target.dir)) {
    fs.mkdirSync(target.dir, { recursive: true });
  }
  // Write + fsync to temporary file first so sudden power loss never corrupts the main file
  const fd = fs.openSync(target.tmp, 'w');
  try {
    fs.writeFileSync(fd, payloadStr, 'utf-8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  // Keep previous valid recovery file as .bak before atomic swap
  if (fs.existsSync(target.main)) {
    try {
      const existing = fs.readFileSync(target.main, 'utf-8');
      JSON.parse(existing);
      fs.writeFileSync(target.bak, existing, 'utf-8');
    } catch {
      // Ignore invalid previous file
    }
  }
  fs.renameSync(target.tmp, target.main);
}

function writeRecoveryAtomic(payloadStr) {
  const targets = getRecoveryTargets();
  let wroteAny = false;
  let lastError = null;
  for (const target of targets) {
    try {
      writeAtomicToTarget(target, payloadStr);
      wroteAny = true;
    } catch (err) {
      lastError = err;
    }
  }
  if (!wroteAny && lastError) {
    throw lastError;
  }
}

function getLegacyRecoveryCandidates() {
  const candidates = [];
  try {
    const appDataDir = app.getPath('appData');
    const currentUserData = path.resolve(app.getPath('userData'));
    if (fs.existsSync(appDataDir)) {
      for (const entry of fs.readdirSync(appDataDir)) {
        if (/^scholardraft/i.test(entry)) {
          const dir = path.resolve(appDataDir, entry);
          if (dir !== currentUserData) {
            candidates.push(path.join(dir, 'scholardraft-recovery.json'));
            candidates.push(path.join(dir, 'scholardraft-recovery.json.bak'));
          }
        }
      }
    }
  } catch {
    // Ignore legacy scan errors
  }
  return candidates;
}

function readRecoverySafe() {
  const targets = getRecoveryTargets();
  const candidates = [];
  for (const t of targets) {
    candidates.push(t.main, t.bak);
  }
  candidates.push(...getLegacyRecoveryCandidates());

  let best = null;
  let bestTime = -1;
  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const raw = fs.readFileSync(candidate, 'utf-8');
      if (!raw || !raw.trim()) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const ts = typeof parsed.updatedAt === 'string'
          ? new Date(parsed.updatedAt).getTime()
          : 0;
        const safeTs = Number.isFinite(ts) ? ts : 0;
        if (!best || safeTs >= bestTime) {
          best = parsed;
          bestTime = safeTs;
        }
      }
    } catch {
      // Fall through to next backup candidate
    }
  }
  return best;
}

function clearRecoveryFiles() {
  const targets = getRecoveryTargets();
  const pathsToDelete = [];
  for (const t of targets) {
    pathsToDelete.push(t.main, t.bak, t.tmp);
  }
  pathsToDelete.push(...getLegacyRecoveryCandidates());
  for (const p of pathsToDelete) {
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {
      // Ignore cleanup errors
    }
  }
}

function findPaperArg(argv) {
  for (const arg of argv.slice(1)) {
    if (
      arg &&
      !arg.startsWith('-') &&
      (arg.endsWith('.scholardraft.json') || arg.endsWith('.json')) &&
      fs.existsSync(arg)
    ) {
      return arg;
    }
  }
  return null;
}

function createApplicationMenu(win) {
  const sendCmd = (channel) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel);
    }
  };

  const template = [
    ...(process.platform === 'darwin'
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'New Project...',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendCmd('scholardraft:menu-new'),
        },
        {
          label: 'Open File...',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendCmd('scholardraft:menu-open'),
        },
        {
          label: 'Recent Projects',
          click: () => sendCmd('scholardraft:menu-recent'),
        },
        { type: 'separator' },
        {
          label: 'Save',
          accelerator: 'CmdOrCtrl+S',
          click: () => sendCmd('scholardraft:menu-save'),
        },
        {
          label: 'Save As...',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => sendCmd('scholardraft:menu-save-as'),
        },
        { type: 'separator' },
        {
          label: 'Export Word (.docx)...',
          accelerator: process.platform === 'darwin' ? 'Cmd+Alt+W' : 'Alt+Shift+W',
          click: () => sendCmd('scholardraft:menu-export-docx'),
        },
        {
          label: 'Export PDF...',
          accelerator: 'CmdOrCtrl+P',
          click: () => sendCmd('scholardraft:menu-export-pdf'),
        },
        { type: 'separator' },
        {
          label: 'Open ScholarDraft Documents Folder',
          click: () => shell.openPath(getScholarDocsDir()),
        },
        { type: 'separator' },
        process.platform === 'darwin' ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        {
          label: 'Reset Paper Zoom',
          accelerator: 'CmdOrCtrl+0',
          click: () => sendCmd('scholardraft:menu-zoom-reset'),
        },
        {
          label: 'Zoom In Paper',
          accelerator: process.platform === 'darwin' ? 'Cmd+=' : 'Ctrl+Shift+=',
          click: () => sendCmd('scholardraft:menu-zoom-in'),
        },
        {
          label: 'Zoom Out Paper',
          accelerator: 'CmdOrCtrl+-',
          click: () => sendCmd('scholardraft:menu-zoom-out'),
        },
        { type: 'separator' },
        {
          label: 'Toggle View Paper Mode',
          accelerator: 'CmdOrCtrl+Shift+F',
          click: () => sendCmd('scholardraft:menu-view-mode'),
        },
        {
          label: 'Toggle Sidebar',
          accelerator: 'CmdOrCtrl+\\',
          click: () => sendCmd('scholardraft:menu-toggle-sidebar'),
        },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check for Updates...',
          click: () => {
            void triggerUpdateCheck(true);
          },
        },
        {
          label: 'Open GitHub Releases Page',
          click: () => shell.openExternal(RELEASES_URL),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 540,
    minHeight: 420,
    title: 'ScholarDraft — Academic Research Paper Editor',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      spellcheck: true,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  createApplicationMenu(mainWindow);
  enableSpelling(mainWindow);

  mainWindow.on('close', () => {
    try {
      mainWindow.webContents.session.flushStorageData();
    } catch {
      // Ignore
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', app.isPackaged ? 'dist' : 'dist-desktop', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingOpenFilePath && fs.existsSync(pendingOpenFilePath)) {
      const target = pendingOpenFilePath;
      pendingOpenFilePath = null;
      try {
        const content = fs.readFileSync(target, 'utf-8');
        mainWindow.webContents.send('scholardraft:opened-external-file', {
          filePath: target,
          fileName: path.basename(target),
          content,
        });
      } catch {
        // Ignore read error
      }
    }

    if (app.isPackaged) {
      setTimeout(() => {
        void triggerUpdateCheck(false);
      }, 3500);
    }
  });
}

// IPC Handlers for Direct Device Filesystem Storage
ipcMain.handle('scholardraft:get-app-info', () => {
  return {
    isDesktop: true,
    platform: process.platform,
    arch: process.arch,
    version: app.getVersion(),
    documentsDir: getScholarDocsDir(),
  };
});

ipcMain.handle(
  'scholardraft:save-paper',
  async (_event, { content, suggestedName, existingPath, forceDialog }) => {
    try {
      let targetPath = !forceDialog && existingPath ? existingPath : null;

      if (!targetPath) {
        const docsDir = getScholarDocsDir();
        const result = await dialog.showSaveDialog(mainWindow, {
          title: 'Save Research Paper',
          defaultPath: path.join(docsDir, suggestedName || 'Academic_Paper.scholardraft.json'),
          filters: [
            { name: 'ScholarDraft Paper (.scholardraft.json)', extensions: ['json'] },
          ],
        });
        if (result.canceled || !result.filePath) {
          return { cancelled: true };
        }
        targetPath = result.filePath;
      }

      fs.writeFileSync(targetPath, content, 'utf-8');
      return {
        cancelled: false,
        filePath: targetPath,
        fileName: path.basename(targetPath),
      };
    } catch (err) {
      return { cancelled: false, error: String(err?.message || err) };
    }
  }
);

ipcMain.handle('scholardraft:open-paper', async () => {
  try {
    const docsDir = getScholarDocsDir();
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open Research Paper',
      defaultPath: docsDir,
      properties: ['openFile'],
      filters: [
        { name: 'ScholarDraft Paper (.scholardraft.json)', extensions: ['json'] },
      ],
    });
    if (result.canceled || !result.filePaths?.[0]) {
      return { cancelled: true };
    }
    const targetPath = result.filePaths[0];
    const content = fs.readFileSync(targetPath, 'utf-8');
    return {
      cancelled: false,
      filePath: targetPath,
      fileName: path.basename(targetPath),
      content,
    };
  } catch (err) {
    return { cancelled: false, error: String(err?.message || err) };
  }
});

ipcMain.handle(
  'scholardraft:save-docx',
  async (_event, { bytes, suggestedName }) => {
    try {
      const docsDir = getScholarDocsDir();
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'Save as Word Document (.docx)',
        defaultPath: path.join(docsDir, suggestedName || 'Academic_Paper.docx'),
        filters: [{ name: 'Word Document', extensions: ['docx'] }],
      });
      if (result.canceled || !result.filePath) {
        return { cancelled: true };
      }
      fs.writeFileSync(result.filePath, Buffer.from(bytes));
      return {
        cancelled: false,
        filePath: result.filePath,
        fileName: path.basename(result.filePath),
      };
    } catch (err) {
      return { cancelled: false, error: String(err?.message || err) };
    }
  }
);

ipcMain.handle(
  'scholardraft:export-pdf',
  async (_event, { suggestedName, pageSize, reportBytes }) => {
    try {
      const docsDir = getScholarDocsDir();
      const report = reportBytes == null ? null : Buffer.from(reportBytes);
      if (report && report.subarray(0, 5).toString() !== '%PDF-') throw Error('Invalid report PDF');
      const result = await dialog.showSaveDialog(mainWindow, {
        title: report ? 'Save AI Check Report' : 'Export Manuscript PDF',
        defaultPath: path.join(docsDir, suggestedName || 'Academic_Paper.pdf'),
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      });
      if (result.canceled || !result.filePath) {
        return { cancelled: true };
      }
      const pdfData = report ?? await mainWindow.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        pageSize: pageSize === 'letter' ? 'Letter' : 'A4',
      });
      fs.writeFileSync(result.filePath, pdfData);
      return {
        cancelled: false,
        filePath: result.filePath,
        fileName: path.basename(result.filePath),
      };
    } catch (err) {
      return { cancelled: false, error: String(err?.message || err) };
    }
  }
);

ipcMain.handle('scholardraft:open-docs-folder', () => {
  return shell.openPath(getScholarDocsDir());
});

ipcMain.handle('scholardraft:save-recovery', (_event, payload) => {
  try {
    writeRecoveryAtomic(JSON.stringify(payload));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
});

ipcMain.on('scholardraft:save-recovery-sync', (event, payload) => {
  try {
    writeRecoveryAtomic(JSON.stringify(payload));
    event.returnValue = true;
  } catch {
    event.returnValue = false;
  }
});

ipcMain.handle('scholardraft:load-recovery', () => {
  return readRecoverySafe();
});

ipcMain.handle('scholardraft:clear-recovery', () => {
  clearRecoveryFiles();
  return { ok: true };
});

ipcMain.handle('scholardraft:open-external-url', (_event, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    return shell.openExternal(url);
  }
  return false;
});

ipcMain.handle('scholardraft:check-updates', () => {
  return triggerUpdateCheck(true);
});

ipcMain.handle('scholardraft:download-update', async () => {
  const updater = getAutoUpdater();
  if (!updater || !app.isPackaged) {
    return { started: false };
  }
  try {
    sendUpdateStatus({ state: 'downloading', percent: 0 });
    await updater.downloadUpdate();
    return { started: true };
  } catch (err) {
    sendUpdateStatus({
      state: 'error',
      message:
        process.platform === 'darwin'
          ? 'macOS requires manual replacement for unsigned builds. Click Open Releases to download the latest .dmg.'
          : String(err?.message || 'Update download failed.'),
    });
    return { started: false, error: String(err?.message || err) };
  }
});

ipcMain.handle('scholardraft:install-update', () => {
  const updater = getAutoUpdater();
  if (!updater || !app.isPackaged) return false;
  try {
    session.defaultSession.flushStorageData();
  } catch {
    // Ignore storage flush errors
  }
  setImmediate(() => {
    updater.quitAndInstall(false, true);
  });
  return true;
});

// Single instance lock & OS file association handling
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  pendingOpenFilePath = findPaperArg(process.argv);

  app.on('second-instance', (_event, argv) => {
    const fileArg = findPaperArg(argv);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (fileArg) {
        try {
          const content = fs.readFileSync(fileArg, 'utf-8');
          mainWindow.webContents.send('scholardraft:opened-external-file', {
            filePath: fileArg,
            fileName: path.basename(fileArg),
            content,
          });
        } catch {
          // Ignore
        }
      }
    }
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        const content = fs.readFileSync(filePath, 'utf-8');
        mainWindow.webContents.send('scholardraft:opened-external-file', {
          filePath,
          fileName: path.basename(filePath),
          content,
        });
      } catch {
        // Ignore
      }
    } else {
      pendingOpenFilePath = filePath;
    }
  });

  app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => {
    try {
      session.defaultSession.flushStorageData();
    } catch {
      // Ignore storage flush errors
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
