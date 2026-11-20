'use client';

import {
  MenuIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SearchIcon,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ElementType,
  type ReactNode,
} from 'react';
import { cn } from '@tnp/ui/lib/utils';
import { SIDEBAR_COOKIE, writeCookie } from '@tnp/ui/lib/shell';
import { ArchAvatar } from '@tnp/ui/components/arch-avatar';
import { Button } from '@tnp/ui/components/button';
import { CommandPalette } from '@tnp/ui/components/command-palette';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@tnp/ui/components/sheet';
import { ThemeToggle } from '@tnp/ui/components/theme-toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@tnp/ui/components/tooltip';

type NavItem = { href: string; label: string; icon: LucideIcon };

type AppShellProps = {
  institution: { name: string; logo?: ReactNode };
  nav: readonly NavItem[];
  /** The current pathname; the longest matching nav href is marked current. */
  currentPath: string;
  /** The router's link component (next/link); a plain anchor by default. */
  linkAs?: ElementType;
  onNavigate: (href: string) => void;
  /** Server-read sidebar cookie, so the first paint has the right width. */
  defaultCollapsed?: boolean;
  /** Account menu, shown at the right of the top bar. */
  userMenu?: ReactNode;
  children: ReactNode;
};

const activeItem = (nav: readonly NavItem[], path: string) =>
  nav
    .filter((item) => path === item.href || path.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

function SidebarNav({
  nav,
  current,
  collapsed,
  linkAs: Link,
  onItemClick,
}: {
  nav: readonly NavItem[];
  current?: NavItem;
  collapsed: boolean;
  linkAs: ElementType;
  onItemClick?: () => void;
}) {
  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-3">
      <ul className="flex flex-col gap-1">
        {nav.map((item) => {
          const isCurrent = item === current;
          const link = (
            <Link
              href={item.href}
              aria-current={isCurrent ? 'page' : undefined}
              onClick={onItemClick}
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-control px-3 type-body-dense text-ink',
                isCurrent ? 'bg-stage text-creator-navy' : 'hover:bg-accent',
                collapsed && 'justify-center px-0',
              )}
            >
              <item.icon aria-hidden className="size-5 shrink-0" strokeWidth={1.5} />
              <span className={cn(collapsed && 'sr-only')}>{item.label}</span>
            </Link>
          );
          return (
            <li key={item.href}>
              {collapsed ? (
                <Tooltip>
                  <TooltipTrigger asChild>{link}</TooltipTrigger>
                  <TooltipContent side="right">{item.label}</TooltipContent>
                </Tooltip>
              ) : (
                link
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Institution({
  institution,
  collapsed,
}: {
  institution: AppShellProps['institution'];
  collapsed: boolean;
}) {
  return (
    <div className={cn('flex items-center gap-3 px-4 py-4', collapsed && 'justify-center px-0')}>
      <span aria-hidden className="shrink-0">
        {institution.logo ?? (
          <ArchAvatar name={institution.name} size={32} className="bg-surface" />
        )}
      </span>
      <span className={cn('type-label text-ink', collapsed && 'sr-only')}>{institution.name}</span>
    </div>
  );
}

function AppShell({
  institution,
  nav,
  currentPath,
  linkAs = 'a',
  onNavigate,
  defaultCollapsed = false,
  userMenu,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const shortcut = useSyncExternalStore(
    () => () => {},
    () => (isMac() ? '⌘\u00a0K' : 'Ctrl\u00a0K'),
    () => 'Ctrl\u00a0K',
  );
  const current = activeItem(nav, currentPath);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    writeCookie(SIDEBAR_COOKIE, next ? 'collapsed' : 'expanded');
  };

  return (
    <div data-slot="app-shell" className="flex min-h-dvh bg-surface">
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-surface px-4 py-3 type-label text-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>

      <aside
        aria-label="Sidebar"
        className={cn(
          'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-muted lg:flex',
          collapsed ? 'w-16' : 'w-62',
        )}
      >
        <Institution institution={institution} collapsed={collapsed} />
        <SidebarNav nav={nav} current={current} collapsed={collapsed} linkAs={linkAs} />
        <div className={cn('p-3', collapsed && 'flex justify-center')}>
          <Button
            variant="ghost"
            className={cn(
              'w-full justify-start gap-3 px-3',
              collapsed && 'size-11 justify-center px-0',
            )}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={toggleCollapsed}
          >
            {collapsed ? (
              <PanelLeftOpenIcon aria-hidden strokeWidth={1.5} className="size-5!" />
            ) : (
              <>
                <PanelLeftCloseIcon aria-hidden strokeWidth={1.5} className="size-5!" />
                <span aria-hidden>Collapse</span>
              </>
            )}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-line bg-surface px-2 lg:px-6">
          <Button
            ref={menuButton}
            variant="ghost"
            className="size-11 px-0 lg:hidden"
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
          >
            <MenuIcon aria-hidden />
          </Button>
          <p className="min-w-0 flex-1 truncate type-title text-ink">{current?.label}</p>
          <Button
            variant="ghost"
            className="size-11 px-0 sm:w-auto sm:px-3"
            aria-keyshortcuts="Control+K Meta+K"
            onClick={() => setPaletteOpen(true)}
          >
            <SearchIcon aria-hidden />
            <span className="sr-only sm:not-sr-only">Search</span>
            <kbd className="hidden rounded-tag border border-line px-1.5 type-label text-ink-muted sm:inline">
              {shortcut}
            </kbd>
          </Button>
          <ThemeToggle />
          {userMenu}
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-app flex-1 p-4 outline-none lg:p-6"
        >
          {children}
        </main>
      </div>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent
          side="left"
          className="w-62 gap-0 p-0"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            menuButton.current?.focus();
          }}
        >
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">{institution.name}</SheetDescription>
          <Institution institution={institution} collapsed={false} />
          <SidebarNav
            nav={nav}
            current={current}
            collapsed={false}
            linkAs={linkAs}
            onItemClick={() => setDrawerOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        items={nav}
        onNavigate={onNavigate}
      />
    </div>
  );
}

export { AppShell, type AppShellProps, type NavItem };
