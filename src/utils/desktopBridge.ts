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

export interface ScholarDesktopAPI {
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
  }) => Promise<DesktopSaveResult>;
  openDocsFolder: () => Promise<string>;
  onMenuCommand: (
    channel:
      | 'scholardraft:menu-open'
      | 'scholardraft:menu-save'
      | 'scholardraft:menu-save-as'
      | 'scholardraft:menu-export-docx'
      | 'scholardraft:menu-export-pdf'
      | 'scholardraft:opened-external-file',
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
