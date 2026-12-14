"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

interface PopoverMenuProps {
  /** 觸發按鈕的內容與樣式。 */
  trigger: ReactNode;
  triggerLabel: string;
  triggerClassName: string;
  /** 選單面板的對齊與寬度（Tailwind class）。 */
  panelClassName: string;
  /** 內容；呼叫 close 關閉選單。 */
  children: (close: () => void) => ReactNode;
}

/** 厚框色塊的下拉選單：點外面或按 Esc 關閉。 */
export function PopoverMenu({
  trigger,
  triggerLabel,
  triggerClassName,
  panelClassName,
  children,
}: PopoverMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open ? (
        <div
          role="menu"
          className={`absolute z-30 mt-2 overflow-hidden rounded-2xl border-[3px] border-foreground bg-white shadow-[5px_5px_0_var(--foreground)] ${panelClassName}`}
        >
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}

interface MenuItemProps {
  onSelect: () => void;
  children: ReactNode;
  selected?: boolean;
  danger?: boolean;
}

export function MenuItem({ onSelect, children, selected = false, danger = false }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className={`flex min-h-11 w-full items-center gap-2 border-b-2 border-foreground px-3 text-left text-sm font-bold last:border-b-0 ${
        selected ? "bg-mint" : "bg-white"
      } ${danger ? "text-red-700" : ""}`}
    >
      {children}
    </button>
  );
}
