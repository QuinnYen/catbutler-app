import type { ComponentProps } from "react";
import { inputClassName } from "@/components/ui/input";
import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn(inputClassName, className)} {...props} />;
}

export { Textarea };
