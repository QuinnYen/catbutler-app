import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** 合併 Tailwind class，後面的覆蓋前面的（shadcn/ui 慣用）。 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
