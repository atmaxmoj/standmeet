// use-theme —— the light/dark choice on `<html>` (.dark, or .light so native controls stay light
// on a dark system). First paint is already right: the inline script in app/layout.tsx sets the
// class from the same storage key before anything renders. This hook takes over after hydration:
// the TopBar toggle writes a localStorage lock, and while nothing is stored the page follows the
// system setting live (matchMedia `change`).
//
// SSR-safe: only effects touch document / localStorage / matchMedia. The state starts unknown
// (null) and is never applied while unknown, so hydration cannot strip the class the inline
// script set (that was a cream flash on every dark load).

'use client';

import { useCallback, useEffect, useState } from 'react';

// STORAGE_KEY —— app/layout.tsx's THEME_BOOT_SCRIPT reads the same key; change both together.
const STORAGE_KEY = 'standmeet-dark';
const DARK_QUERY = '(prefers-color-scheme: dark)';

export function useTheme(): { dark: boolean; toggle: () => void } {
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    setDark(readInitial());
  }, []);

  useEffect(() => {
    dark === null || applyTheme(dark);
  }, [dark]);

  useEffect(() => followSystem(setDark), []);

  const toggle = useCallback(() => {
    setDark((prev) => {
      const next = !prev;
      writeStored(next);
      return next;
    });
  }, []);

  return { dark: dark === true, toggle };
}

function applyTheme(dark: boolean): void {
  const cls = document.documentElement.classList;
  cls.toggle('dark', dark);
  cls.toggle('light', !dark);
}

// followSystem —— while the visitor has not chosen, a system switch (sunset, OS toggle) restyles
// the open page. Returns the effect's cleanup.
function followSystem(set: (dark: boolean) => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const mq = window.matchMedia(DARK_QUERY);
  const onChange = (e: MediaQueryListEvent) => { readStored() === null && set(e.matches); };
  mq.addEventListener('change', onChange);
  return () => { mq.removeEventListener('change', onChange); };
}

function readInitial(): boolean {
  const stored = readStored();
  return stored ?? prefersDark();
}

const STORED: Record<string, boolean> = { '1': true, '0': false };

function readStored(): boolean | null {
  return STORED[safeStorageGet(STORAGE_KEY) ?? ''] ?? null;
}

function writeStored(dark: boolean): void {
  safeStorageSet(STORAGE_KEY, dark ? '1' : '0');
}

function prefersDark(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(DARK_QUERY).matches;
}

function safeStorageGet(key: string): string | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    typeof window === 'undefined' || window.localStorage.setItem(key, value);
  } catch {
    /* private mode etc — silent */
  }
}
