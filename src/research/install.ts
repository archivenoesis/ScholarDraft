import {decodeStandard,type Model} from './offline.mjs';
import manifest from '../../engine.json' with {type:'json'};

export const {name:MODEL_FILE,bytes:MODEL_BYTES,sha256:MODEL_HASH}=manifest.standard;
const legacyHash='d27a6772b9cf63a0bc2e08bbccb90a011c0a5261298804eb4cdc26df716bdb6f';
const legacyFile='research-en-v2.json';
const invalid = 'This file does not match the verified English v2 model. Choose ' + MODEL_FILE + '.';
const previousFile = 'research-en-v1.json';

export async function verifyModel(bytes: ArrayBuffer, allowPrevious = false): Promise<Model> {
  const previous = allowPrevious && bytes.byteLength === 2017321;
  const legacy=bytes.byteLength===2580859;
  if (!previous && !legacy && bytes.byteLength !== MODEL_BYTES) throw Error(invalid);
  const hash = previous ? '4ed47701caf902d9fc33aa068203f3d9f816062cb3b590c52aa33e2728bde490' : legacy ? legacyHash : MODEL_HASH;
  if (!globalThis.crypto?.subtle) throw Error('Use localhost, HTTPS or the desktop app to verify model files.');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, b => b.toString(16).padStart(2, '0')).join('') !== hash) throw Error(invalid);
  if(!previous&&!legacy)return decodeStandard(new Uint8Array(bytes));
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Standard model download. Never include a document, filename,
// current URL, cookies or any user input in the request.
export async function getModelBytes(file: File | undefined, signal: AbortSignal) {
  if (file) {
    if (file.size !== MODEL_BYTES && file.size !== 2580859) throw Error(invalid);
    return file.arrayBuffer();
  }
  const url = location.protocol === 'file:'
    ? 'https://archivenoesis.github.io/ScholarDraft/editor/models/' + MODEL_FILE
    : new URL('./models/' + MODEL_FILE, location.href);
  const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  if (!response.ok || !response.body) throw Error('Download unavailable. Try again or import the model file.');
  const reader = response.body.getReader();
  const bytes = new Uint8Array(MODEL_BYTES);
  let offset = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > MODEL_BYTES) {
      await reader.cancel();
      throw Error(invalid);
    }
    bytes.set(value, offset);
    offset += value.length;
  }
  if (offset !== MODEL_BYTES) throw Error(invalid);
  return bytes.buffer;
}

// Only verified model bytes live here. Manuscripts and results stay in memory.
export function modelStorage(action: 'read' | 'remove' | ArrayBuffer): Promise<ArrayBuffer | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('scholardraft_research', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('models');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('models', action === 'read' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('models');
        // Replace the previous version only after the user installs a verified
        // upgrade. Remove both versions when the user chooses to uninstall.
        const legacy = action === 'read' ? store.get(legacyFile) : store.delete(legacyFile);
        const previous = action === 'read' ? store.get(previousFile) : store.delete(previousFile);
        const request = action === 'read' ? store.get(MODEL_FILE)
          : action === 'remove' ? store.delete(MODEL_FILE) : store.put(action, MODEL_FILE);
        tx.oncomplete = () => resolve(action === 'read' ? request.result ?? legacy.result ?? previous.result : undefined);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
