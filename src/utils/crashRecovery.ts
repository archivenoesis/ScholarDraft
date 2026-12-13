import { PaperDocumentState } from '../types/paper';
import { getDesktopBridge } from './desktopBridge';
import { SavedPaperEntry, validatePaperDocumentState } from './localLibrary';

export interface CrashRecoveryPayload {
  activePaperId: string;
  activeDoc: PaperDocumentState | null;
  savedPapers: SavedPaperEntry[];
  customTemplate?: PaperDocumentState | null;
  updatedAt: string;
}

const IDB_NAME = 'scholardraft_recovery_db';
const IDB_STORE = 'snapshots';
const IDB_KEY = 'latest';

function openRecoveryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdbRecovery(payload: CrashRecoveryPayload): Promise<void> {
  const db = await openRecoveryDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(payload, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function readIdbRecovery(): Promise<CrashRecoveryPayload | null> {
  const db = await openRecoveryDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as CrashRecoveryPayload | undefined) || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function clearIdbRecovery(): Promise<void> {
  const db = await openRecoveryDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function saveCrashRecoverySnapshot(
  payload: CrashRecoveryPayload
): Promise<void> {
  const desktop = getDesktopBridge();
  if (desktop?.saveRecovery) {
    try {
      await desktop.saveRecovery(payload);
    } catch {
      // Ignore
    }
  }
  await writeIdbRecovery(payload);
}

export function flushCrashRecoverySync(payload: CrashRecoveryPayload): void {
  const desktop = getDesktopBridge();
  if (desktop?.saveRecoverySync) {
    try {
      desktop.saveRecoverySync(payload);
    } catch {
      // Ignore
    }
  }
  void writeIdbRecovery(payload);
}

export async function loadLatestCrashRecovery(): Promise<CrashRecoveryPayload | null> {
  const candidates: CrashRecoveryPayload[] = [];
  const desktop = getDesktopBridge();
  if (desktop?.loadRecovery) {
    try {
      const raw = await desktop.loadRecovery();
      if (raw && typeof raw === 'object' && typeof raw.updatedAt === 'string') {
        candidates.push(raw as unknown as CrashRecoveryPayload);
      }
    } catch {
      // Ignore
    }
  }
  const idb = await readIdbRecovery();
  if (idb && typeof idb.updatedAt === 'string') {
    candidates.push(idb);
  }
  if (candidates.length === 0) return null;

  candidates.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  for (const cand of candidates) {
    const validDoc = cand.activeDoc
      ? validatePaperDocumentState(cand.activeDoc)
      : null;
    const validSaved = Array.isArray(cand.savedPapers)
      ? cand.savedPapers.filter(
          (entry): entry is SavedPaperEntry =>
            Boolean(entry && typeof entry.id === 'string' && entry.docState?.editorJson)
        )
      : [];
    const validCustomTemplate = cand.customTemplate
      ? validatePaperDocumentState(cand.customTemplate)
      : null;
    if (validDoc || validSaved.length > 0 || validCustomTemplate) {
      return {
        activePaperId: cand.activePaperId || validSaved[0]?.id || `paper-${Date.now()}`,
        activeDoc: validDoc,
        savedPapers: validSaved,
        customTemplate: validCustomTemplate,
        updatedAt: cand.updatedAt,
      };
    }
  }
  return null;
}

export async function clearCrashRecoverySnapshots(): Promise<void> {
  const desktop = getDesktopBridge();
  if (desktop?.clearRecovery) {
    try {
      await desktop.clearRecovery();
    } catch {
      // Ignore
    }
  }
  await clearIdbRecovery();
}
