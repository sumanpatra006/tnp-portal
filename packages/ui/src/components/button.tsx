import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircleIcon, type LucideIcon } from 'lucide-react';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@tnp/ui/lib/utils';

const buttonVariants = cva(
  [
    'relative inline-flex shrink-0 items-center justify-center gap-2 rounded-control type-label whitespace-nowrap select-none',
    'transition-transform duration-(--duration-fast) ease-out active:translate-y-px',
    '[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
    'disabled:pointer-events-none disabled:bg-muted disabled:text-muted-foreground',
    'aria-busy:pointer-events-none',
  ],
  {
    variants: {
      variant: {
        primary: 'bg-action text-action-ink hover:bg-coral-pressed active:bg-coral-pressed',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/90',
        ghost: 'text-ink hover:bg-accent',
        destructive: 'text-danger hover:bg-accent',
      },
      size: {
        md: 'h-11 px-5',
        // 36px visible, the pseudo-element extends the hit area to 44px.
        sm: "h-9 px-3 after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
      },
    },
    compoundVariants: [
      { variant: 'ghost', size: 'md', class: 'px-4' },
      { variant: 'destructive', size: 'md', class: 'px-4' },
    ],
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** Leading icon; the loading spinner takes its place. */
    icon?: LucideIcon;
    loading?: boolean;
  };

function Button({
  className,
  variant,
  size,
  asChild = false,
  icon: Icon,
  loading = false,
  disabled,
  children,
  type,
  onClick,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';
  const spinner = (
    <LoaderCircleIcon aria-hidden className="animate-spin motion-reduce:animate-none" />
  );

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      // While loading, neither a click nor Enter may submit or re-run the action.
      type={loading ? 'button' : type}
      onClick={loading ? undefined : onClick}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {Icon && (loading ? spinner : <Icon aria-hidden />)}
          {/* Without an icon, the label stays in place (and in the accessible name) under the spinner. */}
          {loading && !Icon ? (
            <>
              <span className="opacity-0">{children}</span>
              <span className="absolute inset-0 flex items-center justify-center">{spinner}</span>
            </>
          ) : (
            children
          )}
        </>
      )}
    </Comp>
  );
}

export { Button, buttonVariants, type ButtonProps };
