import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** 厚框色塊風格的按鈕：粗黑框、hover 時下壓並縮小硬陰影。 */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap border-[3px] border-foreground font-bold transition-[transform,box-shadow,background-color] outline-none focus-visible:ring-[3px] focus-visible:ring-foreground/40 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-white shadow-[3px_3px_0_var(--foreground)] hover:translate-x-[2px] hover:translate-y-[2px] hover:bg-lemon hover:shadow-[1px_1px_0_var(--foreground)]",
        brand:
          "bg-brand shadow-[3px_3px_0_var(--foreground)] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[1px_1px_0_var(--foreground)]",
        ghost: "bg-white hover:bg-lemon",
      },
      size: {
        default: "min-h-11 rounded-[0.875rem] px-4",
        icon: "size-11 rounded-[0.875rem]",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

interface ButtonProps extends ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export { Button, buttonVariants };
