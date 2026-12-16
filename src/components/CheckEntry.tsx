import React from 'react';
import { ArrowUpRight, Monitor } from 'lucide-react';

// Vite eliminates the desktop import entirely when building the browser editor.
export const desktopChecks = import.meta.env.MODE === 'desktop';
type Props = React.ComponentProps<typeof import('./ResearchPanel').default>;

export function DesktopNotice({ home }: { home?: boolean }) {
  return (
    <aside aria-label="AI Check for desktop"
      className={home ? 'mb-10 flex flex-wrap items-center gap-4 rounded-xl border border-blue-200 bg-blue-50 px-5 py-4' : 'p-5 text-sm text-slate-700'}>
      <div className={home ? 'rounded-lg bg-blue-950 p-3 text-white' : 'mb-3 text-blue-900'}>
        <Monitor size={22} aria-hidden />
      </div>
      <div className="flex-1 min-w-48">
        <h2 className="font-semibold text-blue-950">AI Check is available on desktop</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">
          {home ? 'Check a paper or PDF offline in the ScholarDraft desktop app.'
            : 'Save your project and open it in ScholarDraft Desktop to check a paper, section or selection offline.'}
        </p>
      </div>
      <a className={'inline-flex items-center gap-1 text-sm font-semibold text-blue-900 hover:underline focus-visible:outline-blue-800 ' + (home ? '' : 'mt-4')}
        href="https://archivenoesis.github.io/ScholarDraft/#downloads" target="_blank" rel="noopener noreferrer">
        Download desktop app <ArrowUpRight aria-hidden size={16} />
      </a>
    </aside>
  );
}

const CheckEntry: React.ComponentType<Props> = desktopChecks
  ? React.lazy(() => import('./ResearchPanel'))
  : DesktopNotice;
export default CheckEntry;
