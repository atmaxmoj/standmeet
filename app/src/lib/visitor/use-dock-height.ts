// usePublishedHeight —— publishes a bottom bar's height as a CSS variable on <html>, so the page can
// stack on it and pad for it:
//   --sm-dock-h    —— the reader's chat bar (ReaderChat). The consent sheet (grid-public.css
//                     .sm-consent-docked) stacks right above it instead of under it.
//   --sm-consent-h —— the consent sheet itself (ConsentBanner). html:has(.sm-consent-docked) adds it
//                     to scroll-padding-bottom, so a control focused by Tab scrolls clear of the
//                     sheet (MWG form-factor-adaptation; WCAG 2.4.11).
// A bar grows (the conversation fills, the sentence wraps), so a ResizeObserver keeps the number
// current. It is a callback ref, so a bar that mounts late (the consent sheet appears once the
// stored choice is read) still publishes; the variable leaves with the bar.

import { useCallback } from 'react';

export function usePublishedHeight(name: string): (el: HTMLElement | null) => (() => void) | undefined {
  return useCallback((el: HTMLElement | null) => {
    if (el === null) return undefined;
    const root = document.documentElement.style;
    const publish = (): void => { root.setProperty(name, `${el.offsetHeight}px`); };
    const watch = new ResizeObserver(publish);
    watch.observe(el);
    return () => { watch.disconnect(); root.removeProperty(name); };
  }, [name]);
}

// useDockHeight —— the reader's chat bar. From 1700px the chat is a rail and the CSS ignores it.
export function useDockHeight(): ReturnType<typeof usePublishedHeight> {
  return usePublishedHeight('--sm-dock-h');
}
