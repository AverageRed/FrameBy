"use client";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverClose = PopoverPrimitive.Close;

export function PopoverContent({
  className, align = "center", sideOffset = 8, collisionPadding = 8, menu = false, onKeyDown, ...props
}: ComponentProps<typeof PopoverPrimitive.Content> & { menu?: boolean }) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (!menu || event.defaultPrevented || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
          const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"))
            .filter((item) => item.getClientRects().length > 0);
          if (!items.length) return;
          const current = items.findIndex((item) => item === document.activeElement);
          const last = items.length - 1;
          const index = event.key === "Home" ? 0 : event.key === "End" ? last
            : event.key === "ArrowUp" ? (current <= 0 ? last : current - 1)
            : (current + 1) % items.length;
          event.preventDefault();
          items[index].focus();
        }}
        className={cn("studio-popover", className)}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
