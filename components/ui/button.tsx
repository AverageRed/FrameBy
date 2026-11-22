import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva("focus-visible:outline-2 focus-visible:outline-offset-2", {
  variants: {
    variant: { default: "primary", outline: "control", ghost: "icon control" },
  },
  defaultVariants: { variant: "outline" },
});

export function Button({
  asChild, variant, className, ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component data-slot="button" className={cn(buttonVariants({ variant }), className)} {...props} />;
}
