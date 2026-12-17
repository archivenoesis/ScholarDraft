import React from 'react';
import { createPortal } from 'react-dom';
import { ToolRow } from './ToolRow';

// Outside the transformed sheet so page zoom, column width and clipping
// never affect the controls. The bottom dock also keeps the clicked cell still.
export function BlockTools({ children }: { children: React.ReactNode }) {
  const [dock, setDock] = React.useState<Element | null>(null);
  React.useLayoutEffect(() => setDock(document.querySelector('.block-tools-dock')), []);
  return dock && createPortal(
    <ToolRow label="selection tools">{children}</ToolRow>, dock
  );
}
