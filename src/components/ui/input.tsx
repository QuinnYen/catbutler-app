import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** 輸入框外觀；label 包 input 這類自訂容器可直接套這組 class。 */
const inputClassName =
  "min-h-10 w-full rounded-[0.875rem] border-[3px] border-foreground bg-white px-[0.65rem] outline-none focus-visible:ring-[3px] focus-visible:ring-foreground/40 disabled:opacity-50";

function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={cn(inputClassName, className)} {...props} />;
}

export { Input, inputClassName };
