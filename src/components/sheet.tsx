"use client";

import { useEffect, useRef, type ReactNode } from "react";

interface SheetProps {
  open: boolean;
  /** 給輔助工具讀的名稱；畫面上的標題由內容的 SheetHeader 負責。 */
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** 置中的對話框。內容用 SheetHeader、SheetBody、SheetFooter 排成「標題、可捲動內容、按鈕列」。 */
export function Sheet({ open, title, onClose, children }: SheetProps) {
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
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-md overflow-hidden rounded-3xl border-[3px] border-foreground bg-white p-0 text-foreground shadow-[8px_8px_0_var(--foreground)] backdrop:bg-black/50"
    >
      {open ? <div className="flex max-h-[calc(100dvh-3rem)] flex-col">{children}</div> : null}
    </dialog>
  );
}

interface SheetHeaderProps {
  title: string;
  /** 有值時左邊顯示返回鈕（子畫面）。 */
  onBack?: () => void;
  /** 有值時右邊顯示關閉鈕。 */
  onClose?: () => void;
  /** 標題與關閉鈕之間的額外按鈕。 */
  actions?: ReactNode;
}

export function SheetHeader({ title, onBack, onClose, actions }: SheetHeaderProps) {
  const iconButton =
    "flex size-9 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground text-lg font-black leading-none";
  return (
    <header className="flex shrink-0 items-center gap-2 px-4 pb-1 pt-3">
      {onBack ? (
        <button type="button" aria-label="返回" onClick={onBack} className={`${iconButton} bg-white`}>
          ‹
        </button>
      ) : null}
      <h2 className="flex-1 text-lg font-black">{title}</h2>
      {actions}
      {onClose ? (
        <button type="button" aria-label="關閉" onClick={onClose} className={`${iconButton} bg-lemon`}>
          ×
        </button>
      ) : null}
    </header>
  );
}

interface SheetPartProps {
  children: ReactNode;
}

export function SheetBody({ children }: SheetPartProps) {
  return <div className="grid min-h-0 content-start gap-3 overflow-y-auto px-4 pb-3 pt-1">{children}</div>;
}

export function SheetFooter({ children }: SheetPartProps) {
  return (
    <footer className="flex shrink-0 items-center gap-2 border-t-[3px] border-foreground bg-white px-4 py-3">
      {children}
    </footer>
  );
}
