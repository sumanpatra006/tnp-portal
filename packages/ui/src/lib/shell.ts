// Kept out of 'use client' modules so server layouts get the values, not client references.

export const THEME_COOKIE = 'theme';
export const SIDEBAR_COOKIE = 'sidebar';
export const THEMES = ['light', 'dark', 'system'] as const;
export type Theme = (typeof THEMES)[number];

const YEAR = 60 * 60 * 24 * 365;

export function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=${YEAR}; samesite=lax`;
}

/** Runs in <head> before first paint so a saved light/dark choice never flashes. */
export const themeScript = `(function(){var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)(?:;|$)/);if(m)document.documentElement.classList.add(m[1])})()`;
