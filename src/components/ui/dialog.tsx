"use client";

import { ChevronLeft, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

function Dialog(props: ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

/** 置中的對話框。內容用 DialogHeader、DialogBody、DialogFooter 排成「標題、可捲動內容、按鈕列」。 */
function DialogContent({ className, children, ...props }: ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay data-slot="dialog-overlay" className="fixed inset-0 z-50 bg-black/50" />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        aria-describedby={undefined}
        className={cn(
          "fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-3rem)] w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-3xl border-[3px] border-foreground bg-white text-foreground shadow-[8px_8px_0_var(--foreground)] outline-none",
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

interface DialogHeaderProps {
  title: string;
  /** 有值時左邊顯示返回鈕（子畫面）。 */
  onBack?: () => void;
  /** 有值時右邊顯示關閉鈕。 */
  onClose?: () => void;
  /** 標題與關閉鈕之間的額外按鈕。 */
  actions?: ReactNode;
}

function DialogHeader({ title, onBack, onClose, actions }: DialogHeaderProps) {
  const iconButton =
    "flex size-9 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground transition-colors";
  return (
    <header data-slot="dialog-header" className="flex shrink-0 items-center gap-2 px-4 pb-1 pt-3">
      {onBack ? (
        <button type="button" aria-label="返回" onClick={onBack} className={`${iconButton} bg-white hover:bg-lemon`}>
          <ChevronLeft size={18} />
        </button>
      ) : null}
      <DialogPrimitive.Title className="flex-1 text-lg font-black">{title}</DialogPrimitive.Title>
      {actions}
      {onClose ? (
        <button type="button" aria-label="關閉" onClick={onClose} className={`${iconButton} bg-lemon hover:bg-brand`}>
          <X size={18} />
        </button>
      ) : null}
    </header>
  );
}

function DialogBody({ children }: { children: ReactNode }) {
  return (
    <div data-slot="dialog-body" className="grid min-h-0 content-start gap-3 overflow-y-auto px-4 pb-3 pt-1">
      {children}
    </div>
  );
}

function DialogFooter({ children }: { children: ReactNode }) {
  return (
    <footer
      data-slot="dialog-footer"
      className="flex shrink-0 items-center gap-2 border-t-[3px] border-foreground bg-white px-4 py-3"
    >
      {children}
    </footer>
  );
}

export { Dialog, DialogContent, DialogHeader, DialogBody, DialogFooter };
