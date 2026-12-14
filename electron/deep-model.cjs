const { createHash } = require('node:crypto');
const spec = require('../src/research/deep-manifest.json');

// Only this public, pinned asset can be requested. No user-supplied URLs,
// credentials, manuscript details or filesystem destinations cross IPC.
async function downloadModel(signal, report = () => {}) {
  const url = 'https://github.com/' + spec.repo + '/releases/download/' + spec.tag + '/' + spec.filename;
  const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok || !response.body) throw Error('Model release unavailable. Try importing its ZIP.');
  const data = new Uint8Array(spec.bytes);
  let offset = 0;
  let last = 0;
  for await (const chunk of response.body) {
    if (offset + chunk.length > data.length) throw Error('Unexpected model size');
    data.set(chunk, offset);
    offset += chunk.length;
    const percent = Math.floor(offset * 100 / data.length);
    if (percent > last) report(last = percent);
  }
  if (offset !== spec.bytes || createHash('sha256').update(data).digest('hex') !== spec.sha256) {
    throw Error('The downloaded model failed verification.');
  }
  return data.buffer;
}

function enableModelDownload(ipcMain, currentWindow) {
  const active = new Map();
  ipcMain.handle('scholardraft:deep-download', async (event) => {
    const sender = event.sender;
    if (sender !== currentWindow()?.webContents || event.senderFrame !== sender.mainFrame || active.has(sender)) {
      throw Error('Deep download unavailable');
    }
    const controller = new AbortController();
    active.set(sender, controller);
    const stop = () => controller.abort();
    sender.once('destroyed', stop);
    try {
      return await downloadModel(controller.signal, n => {
        if (!sender.isDestroyed()) sender.send('scholardraft:deep-progress', n);
      });
    } finally {
      sender.removeListener('destroyed', stop);
      active.delete(sender);
    }
  });
  ipcMain.on('scholardraft:deep-cancel', event => active.get(event.sender)?.abort());
}
module.exports = { downloadModel, enableModelDownload };
