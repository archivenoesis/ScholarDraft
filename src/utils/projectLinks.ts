import type { PaperDocumentState } from '../types/paper';

// Exclude autosave timestamps. Only a successful file write advances this baseline.
export function fileFingerprint(state: Omit<PaperDocumentState, 'lastSavedAt' | 'version'>) {
  const { templateId, paperSize, citationStyle, filenameMeta, editorJson, references } = state;
  const text = JSON.stringify([templateId, paperSize, citationStyle, filenameMeta, editorJson, references]);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return text.length + '-' + (hash >>> 0);
}

// Keep local write permissions separate from the document, exports and copies.
export interface ProjectLink {
  fileName: string;
  fingerprint?: string;
  desktopPath?: string | null;
  handle?: FileSystemFileHandle | null;
}

const links = new Map<string, ProjectLink>();
const storeName = 'files';
const ready = new Promise<IDBDatabase | null>(resolve => {
  try {
    const request = indexedDB.open('scholardraft_project_links', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
    request.onerror = request.onblocked = () => resolve(null);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction(storeName).objectStore(storeName).getAll();
      read.onerror = () => resolve(null);
      read.onsuccess = () => {
        for (const { id, link } of read.result) links.set(id, link);
        resolve(db);
      };
    };
  } catch {
    resolve(null);
  }
});

let pending = Promise.resolve();

export async function getProjectLink(id: string) {
  await ready;
  await pending;
  return links.get(id);
}

async function sameFile(a: ProjectLink, b: ProjectLink) {
  if (a.desktopPath) return a.desktopPath === b.desktopPath;
  if (!a.handle || !b.handle) return false;
  if (a.handle === b.handle) return true;
  try { return await a.handle.isSameEntry(b.handle); }
  catch { return false; }
}

export function setProjectLink(id: string, link?: ProjectLink) {
  // A freshly opened file supersedes its older local drafts as the write target.
  pending = pending.then(async () => {
    const db = await ready;
    const remove = [id];
    if (link) {
      for (const [otherId, other] of links) {
        if (otherId !== id && await sameFile(link, other)) remove.push(otherId);
      }
    }
    for (const key of remove) links.delete(key);
    if (link) links.set(id, link);
    if (!db) return;
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const key of remove) store.delete(key);
      if (link) store.put({ id, link });
    } catch {
      // In private browsing, keep the link for this session.
    }
  });
  return pending;
}
