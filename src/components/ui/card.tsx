import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** 厚框色塊卡片：粗黑框加硬陰影。非 div 的元素（section、li…）直接套 cardClassName。 */
const cardClassName =
  "rounded-2xl border-[3px] border-foreground bg-white shadow-[4px_4px_0_var(--foreground)]";

const cardVariants = cva(cardClassName);

function Card({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card" className={cn(cardVariants(), className)} {...props} />;
}

export { Card, cardClassName };
