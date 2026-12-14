import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-1.5 py-px text-(length:--studio-text-meta) font-medium whitespace-nowrap [&>svg]:size-3',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        outline: 'text-muted-foreground',
      },
    },
    defaultVariants: { variant: 'secondary' },
  },
);

export type BadgeKind = 'default' | 'not-in-schema' | 'file-only' | 'made-by-schema' | 'field-type' | 'in' | 'out';

/** `kind` says what the badge is for, so a host can restyle one badge without the classes inside it */
export function Badge({
  className,
  variant,
  kind,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { kind?: BadgeKind }) {
  return (
    <span
      data-slot="badge"
      data-studio-part="badge"
      data-kind={kind}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}
