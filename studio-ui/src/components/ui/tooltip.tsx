import * as React from 'react';
import { Tooltip as TooltipPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';
import { useScope } from '@/lib/scope';

export const TooltipProvider = TooltipPrimitive.Provider;

export function Tooltip({ content, children }: { content: React.ReactNode; children: React.ReactNode }) {
  const { container, scoped } = useScope();
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      {(!scoped || container) && (
        <TooltipPrimitive.Portal container={container}>
          <TooltipPrimitive.Content
            sideOffset={4}
            className={cn(
              'z-50 max-w-xs rounded-md bg-primary px-2.5 py-1.5 text-xs text-primary-foreground animate-in fade-in-0 zoom-in-95',
            )}
          >
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      )}
    </TooltipPrimitive.Root>
  );
}
