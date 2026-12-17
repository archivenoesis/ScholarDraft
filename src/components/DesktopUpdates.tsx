import React, { useEffect, useImperativeHandle, useState } from 'react';
import { Download, ExternalLink, RefreshCw, X } from 'lucide-react';
import { getDesktopBridge, type DesktopUpdateStatus } from '../utils/desktopBridge';

const releases = 'https://github.com/archivenoesis/ScholarDraft/releases/latest';

export type UpdateControls = { check: () => void };

// Keep the native Help listener alive across navigation and keep download
// progress renders out of the editor and its autosave effects.
export function DesktopUpdates({ ref, beforeInstall }: {
  ref: React.Ref<UpdateControls>;
  beforeInstall: () => void;
}) {
  const desktop = getDesktopBridge();
  const [status, setStatus] = useState<DesktopUpdateStatus>();
  useEffect(() => desktop?.onMenuCommand('scholardraft:update-status', data => {
    const next = data as DesktopUpdateStatus | undefined;
    if (next?.state) setStatus(next);
  }), [desktop]);

  const run = async (action: 'checkForUpdates' | 'downloadUpdate') => {
    if (!desktop) return;
    const pending = action === 'checkForUpdates' ? 'checking' : 'downloading';
    setStatus({ state: pending });
    try {
      const result = await desktop[action]();
      if (result.started) return;
      // Prefer detailed native errors (e.g. manual installation on macOS).
      setStatus(current => current?.state === pending
        ? { state: 'error', message: result.error || 'Automatic updating is unavailable. Use Releases to download the installer.' }
        : current);
    } catch {
      setStatus({ state: 'error', message: 'Could not contact the updater. Try again or open Releases.' });
    }
  };
  useImperativeHandle(ref, () => ({ check: () => void run('checkForUpdates') }));
  if (!desktop || !status) return null;
  const install = async () => {
    try {
      beforeInstall();
      if (await desktop.installUpdate()) return;
    } catch { /* Keep the app open and offer the installer. */ }
    setStatus({ state: 'error', message: 'Unable to restart and install. Save your work and use Releases.' });
  };
  const { state, version } = status;
  const busy = state === 'checking' || state === 'downloading';
  const primary = 'inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-2 font-semibold text-white hover:bg-blue-800';
  return <aside aria-label="ScholarDraft updates"
    className="no-print fixed bottom-14 right-3 z-[60] w-[min(360px,calc(100vw-24px))] max-h-[70dvh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-900 shadow-xl">
    <div className="flex items-center gap-2">
      <RefreshCw size={16} className={busy ? 'animate-spin text-blue-800' : 'text-blue-800'}/>
      <strong>ScholarDraft updates</strong>
      <button type="button" onClick={() => setStatus(undefined)} aria-label="Dismiss update notice"
        className="ml-auto rounded p-1 text-slate-600 hover:bg-slate-100"><X size={16}/></button>
    </div>
    <p role="status" className="mt-2 text-slate-700 [overflow-wrap:anywhere]">
      {state === 'checking' && 'Checking for updates…'}
      {state === 'available' && `ScholarDraft v${version} is available.`}
      {state === 'not-available' && `ScholarDraft${version ? ' v' + version : ''} is up to date.`}
      {state === 'downloading' && `Downloading update… ${status.percent ?? 0}%`}
      {state === 'downloaded' && `Update v${version} is ready to install.`}
      {state === 'error' && (status.message || 'The update could not be completed.')}
    </p>
    {state === 'downloading' && <progress aria-label="Download progress" className="mt-3 w-full" max={100} value={status.percent ?? 0}/>}
    {!busy && state !== 'not-available' && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
      {state === 'available' && <button className={primary} onClick={() => void run('downloadUpdate')}>
        <Download size={14}/> Download Update
      </button>}
      {state === 'downloaded' && <button className={primary} onClick={() => void install()}>Restart &amp; Install</button>}
      {state === 'error' && <button className={primary} onClick={() => void run('checkForUpdates')}>Retry</button>}
      <button className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-blue-900 hover:bg-blue-50"
        onClick={() => void desktop.openExternalUrl(status.releaseUrl || releases)}>
        <ExternalLink size={14}/> Releases
      </button>
    </div>}
  </aside>;
}
