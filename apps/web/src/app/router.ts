import { useSyncExternalStore } from 'react';
import { current, languagePrefix } from './language.ts';

const site = import.meta.env.BASE_URL;
const base = site + languagePrefix(current.code);
export const REPO_URL = 'https://github.com/sirojkhuja/proofload';

/** The path inside the app, without slashes at the ends. */
export function currentPath(): string {
  const path = window.location.pathname;
  return (path.startsWith(base) ? path.slice(base.length) : path).replace(/^\/|\/$/g, '');
}
/** The address of a page in the current language. */
export const href = (path: string): string => `${base}${path}`;
/** The address of a file such as an image, which is the same for every language. */
export const asset = (path: string): string => `${site}${path}`;
/** The address of a page in another language. */
export const hrefIn = (code: string, path: string): string =>
  `${site}${languagePrefix(code)}${path && `${path}/`}`;

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function navigate(path: string): void {
  window.history.pushState(null, '', href(path));
  window.scrollTo(0, 0);
  notify();
}

export const usePath = (): string =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    window.addEventListener('popstate', listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('popstate', listener);
    };
  }, currentPath);
