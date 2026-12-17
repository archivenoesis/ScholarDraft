import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface TooltipState {
  target: HTMLElement;
  label: string;
  shortcut?: string;
  preferredPos?: 'top' | 'bottom';
}

export const ShortcutTooltipLayer: React.FC = () => {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; ready: boolean }>({
    left: 0,
    top: 0,
    ready: false,
  });

  const tooltipRef = useRef<HTMLDivElement>(null);
  const showTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const visibleSinceRef = useRef<number>(0);
  const activeTargetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const clearTimers = () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };

    const hideImmediate = () => {
      clearTimers();
      activeTargetRef.current = null;
      setTooltip(null);
    };

    const showForElement = (el: HTMLElement, instant = false) => {
      const label = el.getAttribute('data-tooltip')?.trim();
      if (!label) {
        hideImmediate();
        return;
      }
      const shortcut = el.getAttribute('data-shortcut')?.trim() || undefined;
      const posAttr = el.getAttribute('data-tooltip-pos');
      const preferredPos =
        posAttr === 'top' || posAttr === 'bottom' ? posAttr : undefined;

      clearTimers();
      activeTargetRef.current = el;

      const recentlyVisible = Date.now() - visibleSinceRef.current < 350;
      const delay = instant || recentlyVisible ? 0 : 120;

      if (delay === 0) {
        visibleSinceRef.current = Date.now();
        setCoords((prev) => ({ ...prev, ready: false }));
        setTooltip({ target: el, label, shortcut, preferredPos });
      } else {
        showTimerRef.current = window.setTimeout(() => {
          if (!el.isConnected) return;
          visibleSinceRef.current = Date.now();
          setCoords((prev) => ({ ...prev, ready: false }));
          setTooltip({ target: el, label, shortcut, preferredPos });
        }, delay);
      }
    };

    const handleMouseOver = (e: MouseEvent) => {
      if(!window.matchMedia('(any-hover: hover)').matches)return;
      const raw = e.target as HTMLElement | null;
      const el = raw?.closest?.('[data-tooltip]') as HTMLElement | null;
      if (!el) {
        if (activeTargetRef.current) hideImmediate();
        return;
      }
      if (activeTargetRef.current === el) return;
      showForElement(el, Boolean(activeTargetRef.current));
    };

    const handleMouseOut = (e: MouseEvent) => {
      const related = e.relatedTarget as HTMLElement | null;
      const nextEl = related?.closest?.('[data-tooltip]') as HTMLElement | null;
      if (nextEl && nextEl === activeTargetRef.current) return;
      if (!nextEl) {
        clearTimers();
        hideTimerRef.current = window.setTimeout(() => {
          activeTargetRef.current = null;
          setTooltip(null);
        }, 40);
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      const raw = e.target as HTMLElement | null;
      if (!raw || raw.tagName === 'INPUT' || raw.tagName === 'TEXTAREA') return;
      // Show on keyboard focus-visible navigation
      if (typeof raw.matches === 'function' && !raw.matches(':focus-visible')) {
        return;
      }
      const el = raw.closest?.('[data-tooltip]') as HTMLElement | null;
      if (el) {
        showForElement(el, false);
      }
    };

    const handleFocusOut = () => {
      hideImmediate();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        hideImmediate();
      }
    };

    document.addEventListener('mouseover', handleMouseOver, true);
    document.addEventListener('mouseout', handleMouseOut, true);
    document.addEventListener('mousedown', hideImmediate, true);
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    document.addEventListener('scroll', hideImmediate, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', hideImmediate);

    return () => {
      clearTimers();
      document.removeEventListener('mouseover', handleMouseOver, true);
      document.removeEventListener('mouseout', handleMouseOut, true);
      document.removeEventListener('mousedown', hideImmediate, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      document.removeEventListener('scroll', hideImmediate, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', hideImmediate);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current || !tooltip.target.isConnected) return;

    const targetRect = tooltip.target.getBoundingClientRect();
    const tipRect = tooltipRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    let left = targetRect.left + targetRect.width / 2 - tipRect.width / 2;
    left = Math.max(margin, Math.min(left, vw - tipRect.width - margin));

    const fitsBelow = targetRect.bottom + margin + tipRect.height <= vh - margin;
    const fitsAbove = targetRect.top - margin - tipRect.height >= margin;

    let top: number;
    if (tooltip.preferredPos === 'top') {
      top = fitsAbove
        ? targetRect.top - tipRect.height - margin
        : targetRect.bottom + margin;
    } else if (tooltip.preferredPos === 'bottom') {
      top = fitsBelow
        ? targetRect.bottom + margin
        : targetRect.top - tipRect.height - margin;
    } else {
      top = fitsBelow
        ? targetRect.bottom + margin
        : fitsAbove
          ? targetRect.top - tipRect.height - margin
          : Math.max(margin, vh - tipRect.height - margin);
    }

    setCoords({ left, top, ready: true });
  }, [tooltip]);

  if (!tooltip || !tooltip.target.isConnected) return null;

  return (
    <div
      ref={tooltipRef}
      role="tooltip"
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
      }}
      className={`no-print fixed z-[9999] pointer-events-none select-none flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-slate-900/95 text-white border border-slate-700/80 shadow-xl text-[11px] font-sans max-w-xs transition-opacity duration-75 ${
        coords.ready ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <span className="font-medium text-slate-50 leading-tight">
        {tooltip.label}
      </span>
      {tooltip.shortcut && (
        <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600/80 text-[10px] font-mono-tabular font-semibold text-blue-200 tracking-wide whitespace-nowrap">
          {tooltip.shortcut}
        </kbd>
      )}
    </div>
  );
};
