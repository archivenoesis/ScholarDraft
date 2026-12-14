import { PaperDocumentState, PaperHeaderData, TemplateId } from '../types/paper';
import { formatAcademicFilename, sanitizeFilenameForDownload } from './academicHelpers';
import { getDesktopBridge } from './desktopBridge';

export const LOCAL_LIBRARY_KEY = 'scholardraft_saved_papers_v1';
export const ACTIVE_PAPER_ID_KEY = 'scholardraft_active_doc_id_v1';

export interface SavedPaperEntry {
  id: string;
  title: string;
  filename: string;
  templateId: TemplateId;
  wordCount: number;
  updatedAt: string;
  docState: PaperDocumentState;
}

export function extractPaperTitle(
  editorJson: Record<string, unknown>,
  fallback: string
): string {
  const content = Array.isArray(editorJson?.content)
    ? (editorJson.content as Array<Record<string, unknown>>)
    : [];
  for (const node of content) {
    if (node.type === 'paperHeader') {
      const data = ((node.attrs || {}) as Record<string, unknown>)
        .data as Partial<PaperHeaderData> | undefined;
      const t = data?.title?.trim();
      if (t) return t;
    }
  }
  for (const node of content) {
    if (node.type === 'heading' && Array.isArray(node.content)) {
      const t = node.content
        .map((c) => String((c as Record<string, unknown>).text || ''))
        .join('')
        .trim();
      if (t) return t;
    }
  }
  return fallback || 'Untitled Research Paper';
}

export function loadSavedPapers(): SavedPaperEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedPaperEntry =>
        Boolean(item && typeof item.id === 'string' && item.docState?.editorJson)
    );
  } catch {
    return [];
  }
}

function persistSavedPapers(entries: SavedPaperEntry[]): void {
  try {
    localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota overflow
  }
}

export function replaceSavedPapers(entries: SavedPaperEntry[]): SavedPaperEntry[] {
  persistSavedPapers(entries);
  return entries;
}

export function mergeSavedPapers(
  localEntries: SavedPaperEntry[],
  recoveryEntries: SavedPaperEntry[]
): SavedPaperEntry[] {
  const byId = new Map<string, SavedPaperEntry>();
  for (const entry of [...localEntries, ...recoveryEntries]) {
    const existing = byId.get(entry.id);
    if (!existing) {
      byId.set(entry.id, entry);
      continue;
    }
    const existingTs = new Date(existing.updatedAt || 0).getTime() || 0;
    const candidateTs = new Date(entry.updatedAt || 0).getTime() || 0;
    if (candidateTs >= existingTs) {
      byId.set(entry.id, entry);
    }
  }
  const merged = Array.from(byId.values()).sort(
    (a, b) =>
      (new Date(b.updatedAt || 0).getTime() || 0) -
      (new Date(a.updatedAt || 0).getTime() || 0)
  );
  persistSavedPapers(merged);
  return merged;
}

export function makeSavedPaperEntry(
  paperId: string,
  docState: PaperDocumentState,
  wordCount: number,
  now = docState.lastSavedAt
): SavedPaperEntry {
  const filename = formatAcademicFilename(docState.filenameMeta);
  const title = extractPaperTitle(docState.editorJson, filename);
  return {
    id: paperId,
    title,
    filename,
    templateId: docState.templateId,
    wordCount,
    updatedAt: now,
    docState: {
      ...docState,
      lastSavedAt: now,
    },
  };

}

export function upsertSavedPaper(
  paperId: string,
  docState: PaperDocumentState,
  wordCount: number,
  requireWrite = false
): SavedPaperEntry[] {
  const entry = makeSavedPaperEntry(paperId, docState, wordCount, new Date().toISOString());
  const withoutCurrent = loadSavedPapers().filter((e) => e.id !== paperId);
  const next = [entry, ...withoutCurrent];
  if (requireWrite) localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(next));
  else persistSavedPapers(next);
  return next;
}

export function deleteSavedPaper(paperId: string): SavedPaperEntry[] {
  const next = loadSavedPapers().filter((e) => e.id !== paperId);
  persistSavedPapers(next);
  return next;
}

export function downloadPaperFile(docState: PaperDocumentState): string {
  const baseName = sanitizeFilenameForDownload(
    formatAcademicFilename(docState.filenameMeta)
  );
  const fileName = `${baseName}.scholardraft.json`;
  const blob = new Blob([JSON.stringify(docState, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}

export async function savePaperToDisk(
  docState: PaperDocumentState,
  existingHandle?: FileSystemFileHandle | null,
  existingDesktopPath?: string | null,
  forceDialog = false
): Promise<{
  handle: FileSystemFileHandle | null;
  desktopPath?: string | null;
  fileName: string;
  cancelled?: boolean;
}> {
  const baseName = sanitizeFilenameForDownload(
    formatAcademicFilename(docState.filenameMeta)
  );
  const suggestedName = `${baseName}.scholardraft.json`;
  const payload = JSON.stringify(docState, null, 2);

  // 1. Desktop Electron native filesystem (full power over device storage)
  const desktop = getDesktopBridge();
  if (desktop) {
    const res = await desktop.savePaper({
      content: payload,
      suggestedName,
      existingPath: existingDesktopPath,
      forceDialog,
    });
    if (res.cancelled) {
      return { handle: null, desktopPath: existingDesktopPath || null, fileName: '', cancelled: true };
    }
    if (!res.error && res.filePath) {
      return {
        handle: null,
        desktopPath: res.filePath,
        fileName: res.fileName || suggestedName,
      };
    }
    throw new Error(res.error || 'The project file could not be saved.');
  }

  // 2. Native File System Access API in top-level browser contexts
  const canUsePicker =
    typeof window !== 'undefined' &&
    window.self === window.top &&
    'showSaveFilePicker' in window;

  if (existingHandle && !forceDialog) {
    try {
      const writable = await existingHandle.createWritable();
      await writable.write(payload);
      await writable.close();
      return { handle: existingHandle, fileName: existingHandle.name };
    } catch (error) {
      throw new Error(`Could not update “${existingHandle.name}”. Check write access or use Save As to choose another file. ${(error as Error).message}`);
    }
  }

  if (canUsePicker) {
    try {
      const picker = (
        window as unknown as {
          showSaveFilePicker: (opts: unknown) => Promise<FileSystemFileHandle>;
        }
      ).showSaveFilePicker;
      const handle = await picker({
        suggestedName,
        types: [
          {
            description: 'ScholarDraft Paper File',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(payload);
      await writable.close();
      return { handle, fileName: handle.name };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return { handle: null, fileName: '', cancelled: true };
      }
      if ((err as Error)?.name !== 'SecurityError') throw err;
    }
  }

  const downloadedName = downloadPaperFile(docState);
  return { handle: null, fileName: downloadedName };
}

export async function writeHandleIfLinked(
  docState: PaperDocumentState,
  existingHandle: FileSystemFileHandle | null,
  existingDesktopPath?: string | null
): Promise<boolean> {
  const payload = JSON.stringify(docState, null, 2);
  const desktop = getDesktopBridge();
  if (desktop && existingDesktopPath) {
    const res = await desktop.savePaper({
      content: payload,
      suggestedName: 'paper.scholardraft.json',
      existingPath: existingDesktopPath,
      forceDialog: false,
    });
    return Boolean(!res.cancelled && !res.error && res.filePath);
  }
  if (!existingHandle) return false;
  try {
    const writable = await existingHandle.createWritable();
    await writable.write(payload);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export function validatePaperDocumentState(
  raw: unknown
): PaperDocumentState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<PaperDocumentState>;
  if (candidate.editorJson?.type !== 'doc' || !Array.isArray(candidate.editorJson.content) ||
      !candidate.templateId || !['ieee', 'apa', 'imrad', 'slr', 'blank'].includes(candidate.templateId)) return null;
  return {
    version: candidate.version || 1,
    templateId: candidate.templateId,
    paperSize: candidate.paperSize || 'a4',
    citationStyle: candidate.citationStyle || 'ieee',
    filenameMeta: candidate.filenameMeta || {
      conferenceTrack: 'IEEE_Conference',
      lastName: 'LASTNAME',
      firstName: 'FirstName',
      useAutoConvention: true,
      customTitle: 'Research_Paper',
    },
    editorJson: candidate.editorJson,
    references: Array.isArray(candidate.references) ? candidate.references : [],
    lastSavedAt: candidate.lastSavedAt || new Date().toISOString(),
  };
}
