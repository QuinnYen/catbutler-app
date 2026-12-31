"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface NumberFieldProps {
  value: number;
  min: number;
  max: number;
  label: string;
  onCommit: (value: number) => void;
  className?: string;
}

/** 可以先清空再輸入的整數欄位；離開欄位時才套用（超出範圍會夾回上下限）。 */
export function NumberField({ value, min, max, label, onCommit, className = "" }: NumberFieldProps) {
  const [text, setText] = useState<string | null>(null);

  function commit() {
    if (text === null) return;
    const parsed = Number.parseInt(text, 10);
    setText(null);
    if (Number.isNaN(parsed)) return;
    onCommit(Math.min(max, Math.max(min, parsed)));
  }

  return (
    <Input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      aria-label={label}
      value={text ?? value}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      className={cn("text-center", className)}
    />
  );
}
