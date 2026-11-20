'use client';

import { Command } from 'cmdk';
import { SearchIcon, type LucideIcon } from 'lucide-react';
import { useRef } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@tnp/ui/components/dialog';

type CommandItem = { href: string; label: string; icon: LucideIcon };

type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly CommandItem[];
  onNavigate: (href: string) => void;
};

function CommandPalette({ open, onOpenChange, items, onNavigate }: CommandPaletteProps) {
  // Opened by shortcut, not a Radix trigger, so return focus to wherever it was.
  const returnTo = useRef<Element | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="top-24 max-w-xl translate-y-0 gap-0 overflow-hidden p-0"
        onOpenAutoFocus={() => {
          returnTo.current = document.activeElement;
        }}
        onCloseAutoFocus={(e) => {
          const target = returnTo.current;
          if (target instanceof HTMLElement && target.isConnected && target !== document.body) {
            e.preventDefault();
            target.focus();
          }
        }}
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Type to filter, then press Enter to go.
        </DialogDescription>
        <Command label="Command palette" className="flex flex-col">
          <div className="flex items-center gap-3 border-b border-line px-4 pr-14">
            <SearchIcon aria-hidden className="size-5 shrink-0 text-ink-muted" strokeWidth={1.5} />
            <Command.Input
              placeholder="Go to…"
              className="h-14 w-full bg-transparent px-2 type-body text-ink placeholder:text-ink-muted"
            />
          </div>
          <Command.List className="max-h-80 overflow-y-auto overscroll-contain p-2">
            <Command.Empty className="px-3 py-6 text-center type-body-dense text-ink-muted">
              No matches.
            </Command.Empty>
            <Command.Group
              heading="Go to"
              className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:type-label [&_[cmdk-group-heading]]:text-ink-muted"
            >
              {items.map(({ href, label, icon: Icon }) => (
                <Command.Item
                  key={href}
                  value={`${label} ${href}`}
                  onSelect={() => {
                    onOpenChange(false);
                    onNavigate(href);
                  }}
                  className="flex min-h-11 cursor-default items-center gap-3 rounded-control px-3 type-body-dense text-ink select-none data-[selected=true]:bg-accent"
                >
                  <Icon aria-hidden className="size-5 text-ink-muted" strokeWidth={1.5} />
                  {label}
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

export { CommandPalette, type CommandItem, type CommandPaletteProps };
