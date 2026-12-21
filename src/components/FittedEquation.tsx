import React from 'react';

// Let the column shrink below the natural formula width without creating
// a scroll container. KaTeX scripts can paint outside the line box in print.
export function FittedEquation({html, fallback, className = ''}: {
  html: string | null; fallback?: string; className?: string;
}) {
  const formula = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const math = formula.current!;
    const column = math.parentElement!;
    // Measure in layout pixels so the editor's own zoom cancels out.
    // Keep the equation number outside the scaled area.
    const fit = () => {
      const width = column.clientWidth;
      const natural = math.offsetWidth;
      if (width > 1 && natural) {
        // Chromium rounds offsetWidth again after applying zoom. Refitting
        // for each fraction of a pixel can alternate two sizes forever,
        // triggering pagination on every frame. Keep the existing fit while
        // it is within one pixel of the target and still fits the column.
        const current = Number(math.style.zoom) || 1;
        const overflow = natural * current > width;
        const zoom = natural > width ? 0.98 * width / natural : 1;
        if (!overflow && Math.abs(zoom - current) * natural <= 1) return;
        if (zoom === 1 && current < 1 && natural >= width - 1) return;
        math.style.zoom = zoom < 1 ? String(zoom) : '';
      }
    };
    fit();
    // Scaling changes the row height. Defer writes until after resize delivery.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    observer.observe(column);
    observer.observe(math);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [html, fallback]);

  return (
    <div className="flex-1 min-w-0 text-center leading-none">
      <div
        ref={formula}
        className={`katex-display-block inline-block align-middle w-max ${className}`}
        dangerouslySetInnerHTML={html == null ? undefined : {__html: html}}
      >{html == null ? fallback : null}</div>
    </div>
  );
}
