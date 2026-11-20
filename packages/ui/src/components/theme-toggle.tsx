'use client';

import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@tnp/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@tnp/ui/components/dropdown-menu';
import { THEME_COOKIE, THEMES, writeCookie, type Theme } from '@tnp/ui/lib/shell';

const OPTIONS = [
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
  { value: 'system', label: 'System', icon: MonitorIcon },
] as const satisfies ReadonlyArray<{ value: Theme; label: string; icon: unknown }>;

const isTheme = (v: string): v is Theme => (THEMES as readonly string[]).includes(v);

function readTheme(): Theme {
  const saved = new RegExp(`(?:^|; )${THEME_COOKIE}=([a-z]+)`).exec(document.cookie)?.[1];
  return saved && isTheme(saved) ? saved : 'system';
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.remove('light', 'dark');
  if (theme !== 'system') root.classList.add(theme);
  writeCookie(THEME_COOKIE, theme);
}

function ThemeToggle() {
  // Read on open, not on render, so server and client markup always match.
  const [theme, setTheme] = useState<Theme>('system');
  return (
    <DropdownMenu onOpenChange={(open) => open && setTheme(readTheme())}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="size-11 px-0" aria-label="Theme">
          <SunIcon aria-hidden className="dark:hidden" />
          <MoonIcon aria-hidden className="hidden dark:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Theme</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(v) => {
            if (!isTheme(v)) return;
            applyTheme(v);
            setTheme(v);
          }}
        >
          {OPTIONS.map(({ value, label, icon: Icon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <Icon aria-hidden />
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export { ThemeToggle };
