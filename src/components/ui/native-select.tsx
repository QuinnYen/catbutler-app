import type { ComponentProps } from "react";
import { inputClassName } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** 瀏覽器原生下拉（手機上有系統選單），外觀與 Input 一致。 */
function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return <select data-slot="native-select" className={cn(inputClassName, className)} {...props} />;
}

export { NativeSelect };
