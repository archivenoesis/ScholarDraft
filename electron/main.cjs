const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fs = require('fs');
const path = require('path');

let mainWindow = null;
let pendingOpenFilePath = null;

function getScholarDocsDir() {
  const docs = app.getPath('documents');
  const dir = path.join(docs, 'ScholarDraft');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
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
          label: 'Open Paper from Computer...',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendCmd('scholardraft:menu-open'),
        },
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
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'ScholarDraft — Academic Research Paper Editor',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  createApplicationMenu(mainWindow);

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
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
  async (_event, { suggestedName, pageSize }) => {
    try {
      const docsDir = getScholarDocsDir();
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'Export Manuscript PDF',
        defaultPath: path.join(docsDir, suggestedName || 'Academic_Paper.pdf'),
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      });
      if (result.canceled || !result.filePath) {
        return { cancelled: true };
      }
      const pdfData = await mainWindow.webContents.printToPDF({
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

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
