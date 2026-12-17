"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Fi } from "./icon";

/**
 * Right-hand slide-in panel for quick previews, built on a modal <dialog>: focus stays inside,
 * Escape or a click on the backdrop closes it. Styled by `.p-drawer` in src/app/portal-theme.css.
 * Children are the panel body below the title bar (typically a header, a scrolling middle and a footer).
 */
export function SideDrawer({
  open,
  onClose,
  label,
  icon = "eye",
  labelledBy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** Small caption in the title bar, e.g. "College preview". */
  label: string;
  icon?: string;
  /** Id of the heading that names the record; falls back to `label`. */
  labelledBy?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="p-drawer"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex h-full flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-3">
            <Fi name={icon} /> {label}
          </p>
          <button type="button" onClick={onClose} className="p-icon-action" aria-label="Close preview">
            <Fi name="cross-small" className="text-base" />
          </button>
        </div>
        {open ? children : null}
      </div>
    </dialog>
  );
}
