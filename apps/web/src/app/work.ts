import { useEffect, useRef } from 'react';

type Listener = (ids: string[]) => void;
const listeners = new Set<Listener>();

/** Tells the open page that the account brought work from another browser. */
export const announceWork = (ids: string[]): void => listeners.forEach((l) => l(ids));

/** Calls the listener with ids such as `draft:url-shortener`. */
export function useReceivedWork(listener: Listener): void {
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  });
  useEffect(() => {
    const call: Listener = (ids) => latest.current(ids);
    listeners.add(call);
    return () => {
      listeners.delete(call);
    };
  }, []);
}
