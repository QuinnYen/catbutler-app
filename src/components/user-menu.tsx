"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { AppUser } from "@/schemas/user";

interface UserMenuProps {
  user: AppUser;
  onSignOut: () => void;
}

/** 頭像按鈕，點開下拉選單（設定、登出）。 */
export function UserMenu({ user, onSignOut }: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const initial = (user.displayName ?? user.email ?? "?").slice(0, 1).toUpperCase();
  const itemClass = "block min-h-11 w-full px-3 py-2.5 text-left text-sm font-bold hover:bg-mint";

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-label="帳號選單"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="relative flex size-[3.25rem] items-center justify-center rounded-2xl border-[3px] border-foreground bg-mint text-xl font-black"
      >
        {initial}
        <span
          aria-hidden="true"
          className="absolute -bottom-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border-[2.5px] border-foreground bg-lemon text-[10px] leading-none"
        >
          ▾
        </span>
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute left-0 top-[calc(100%+0.6rem)] z-10 w-44 overflow-hidden rounded-2xl border-[3px] border-foreground bg-white shadow-[5px_5px_0_var(--foreground)]"
        >
          <Link role="menuitem" href="/app/settings" className={itemClass}>
            設定
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={onSignOut}
            className={`${itemClass} border-t-2 border-foreground text-red-700`}
          >
            登出
          </button>
        </div>
      ) : null}
    </div>
  );
}
