export interface DesktopAppInfo {
  isDesktop: boolean;
  platform: string;
  arch: string;
  version: string;
  documentsDir: string;
}

export interface DesktopSaveResult {
  cancelled?: boolean;
  filePath?: string;
  fileName?: string;
  error?: string;
}

export interface DesktopOpenResult {
  cancelled?: boolean;
  filePath?: string;
  fileName?: string;
  content?: string;
  error?: string;
}

export interface DesktopUpdateStatus {
  state:
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'error';
  version?: string;
  percent?: number;
  message?: string;
  releaseUrl?: string;
}

export interface DesktopRecoverySnapshot {
  activePaperId: string;
  activeDoc: unknown;
  savedPapers: unknown[];
  customTemplate?: unknown;
  updatedAt: string;
}

export interface ScholarDesktopAPI {
  downloadDeepModel?: (report: (percent: number) => void) => Promise<ArrayBuffer>;
  cancelDeepModel?: () => void;
  getAppInfo: () => Promise<DesktopAppInfo>;
  savePaper: (payload: {
    content: string;
    suggestedName: string;
    existingPath?: string | null;
    forceDialog?: boolean;
  }) => Promise<DesktopSaveResult>;
  openPaper: () => Promise<DesktopOpenResult>;
  saveDocx: (payload: {
    bytes: Uint8Array;
    suggestedName: string;
  }) => Promise<DesktopSaveResult>;
  exportPdf: (payload: {
    suggestedName: string;
    pageSize: 'a4' | 'letter';
    reportBytes?: Uint8Array;
  }) => Promise<DesktopSaveResult>;
  openDocsFolder: () => Promise<string>;
  saveRecovery?: (payload: DesktopRecoverySnapshot) => Promise<{ ok: boolean; error?: string }>;
  saveRecoverySync?: (payload: DesktopRecoverySnapshot) => boolean;
  loadRecovery?: () => Promise<DesktopRecoverySnapshot | null>;
  clearRecovery?: () => Promise<{ ok: boolean }>;
  openExternalUrl: (url: string) => Promise<boolean>;
  checkForUpdates: () => Promise<{ started: boolean; error?: string }>;
  downloadUpdate: () => Promise<{ started: boolean; error?: string }>;
  installUpdate: () => Promise<boolean>;
  onMenuCommand: (
    channel:
      | 'scholardraft:menu-new'
      | 'scholardraft:menu-recent'
      | 'scholardraft:menu-open'
      | 'scholardraft:menu-save'
      | 'scholardraft:menu-save-as'
      | 'scholardraft:menu-export-docx'
      | 'scholardraft:menu-export-pdf'
      | 'scholardraft:menu-zoom-in'
      | 'scholardraft:menu-zoom-out'
      | 'scholardraft:menu-zoom-reset'
      | 'scholardraft:menu-view-mode'
      | 'scholardraft:menu-toggle-sidebar'
      | 'scholardraft:opened-external-file'
      | 'scholardraft:update-status',
    handler: (data?: unknown) => void
  ) => () => void;
}

declare global {
  interface Window {
    scholarDesktop?: ScholarDesktopAPI;
  }
}

export function getDesktopBridge(): ScholarDesktopAPI | null {
  if (typeof window !== 'undefined' && window.scholarDesktop) {
    return window.scholarDesktop;
  }
  return null;
}

export function isDesktopApp(): boolean {
  return Boolean(getDesktopBridge());
}
