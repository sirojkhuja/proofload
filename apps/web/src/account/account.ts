import { createStore, useStore } from 'zustand';
import type { Store, SyncItem } from '@proofload/persistence';
import { href } from '../app/router.ts';
import { announceWork } from '../app/work.ts';

// Accounts are optional. A static host has no server for them, and then nothing here runs.

export type Provider = 'github' | 'google';
export interface User {
  id: string;
  name: string;
  email: string;
}
interface AccountState {
  /** Empty until the server has answered, and when it offers no sign-in. */
  providers: Provider[];
  loaded: boolean;
  user: User | null;
  sync: 'idle' | 'busy' | 'saved' | 'failed' | 'full';
  /** This browser holds the work of somebody else, so the learner has to decide first. */
  conflict: boolean;
}

const api = createStore<AccountState>(() => ({
  providers: [],
  loaded: false,
  user: null,
  sync: 'idle',
  conflict: false,
}));
export const useAccount = <T>(selector: (state: AccountState) => T): T => useStore(api, selector);

const SAVE_DELAY_MS = 2_000;
const LOOK_AGAIN_MS = 60_000;

/** The storage is a large module, and visitors without an account do not need it at once. */
const openStore = async (): Promise<Store> => (await import('../app/store.ts')).store;

const post = (path: string, body: unknown): Promise<Response> =>
  fetch(`/api/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

export async function startAccount(): Promise<void> {
  if (!import.meta.env.VITE_ACCOUNTS) return;
  try {
    const response = await fetch('/api/me');
    if (!response.ok) return;
    const { providers, user } = (await response.json()) as Pick<AccountState, 'providers' | 'user'>;
    api.setState({ providers, user });
    if (user) await connect(user);
  } catch {
    // Offline or without a server, everything except accounts still works.
  } finally {
    api.setState({ loaded: true });
  }
}

async function connect(user: User): Promise<void> {
  const store = await openStore();
  const known = await store.account();
  if (known && known.owner !== user.id) {
    api.setState({ conflict: true });
    return;
  }
  if (!known) await store.joinAccount(user.id);
  api.setState({ conflict: false });
  let timer: ReturnType<typeof setTimeout> | undefined;
  store.onChange = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), SAVE_DELAY_MS);
  };
  window.addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => {
    // Send before the learner leaves, and look for news when they come back.
    if (document.hidden || Date.now() - lastSync > LOOK_AGAIN_MS) void syncNow();
  });
  void syncNow();
}

let lastSync = 0;
let running: Promise<boolean> | null = null;
let again = false;

/** Sends and receives until both sides are the same. Returns whether that worked. */
export function syncNow(): Promise<boolean> {
  if (running) {
    again = true;
    return running;
  }
  running = exchange().finally(() => {
    running = null;
  });
  return running;
}

async function exchange(): Promise<boolean> {
  const { user, conflict } = api.getState();
  if (!user || conflict) return false;
  api.setState({ sync: 'busy' });
  try {
    const store = await openStore();
    for (let more = true; more;) {
      again = false;
      const waiting = await store.changesToSend();
      const since = (await store.account())?.revision ?? 0;
      const response = await post('sync', { user: user.id, since, changes: waiting.items });
      if (!response.ok) {
        if (response.status === 401) api.setState({ user: null });
        api.setState({ sync: response.status === 507 ? 'full' : 'failed' });
        return false;
      }
      const news = (await response.json()) as {
        revision: number;
        changes: SyncItem[];
        more: boolean;
      };
      const received = await store.receive(news.changes, news.revision);
      await store.markSent(waiting.items);
      if (received.length > 0) announceWork(received);
      more = waiting.more || news.more || again;
    }
    lastSync = Date.now();
    api.setState({ sync: 'saved' });
    return true;
  } catch {
    api.setState({ sync: 'failed' });
    return false;
  }
}

/** Goes to the provider, and comes back to the account page. */
export async function signIn(provider: Provider): Promise<void> {
  const page = window.location.origin + href('account/');
  const response = await post('auth/sign-in/social', {
    provider,
    callbackURL: page,
    errorCallbackURL: page,
  });
  if (!response.ok) throw new Error(String(response.status));
  const { url } = (await response.json()) as { url: string };
  window.location.assign(url);
}

const request = async (path: string) => {
  const response = await post(path, {});
  if (!response.ok) throw new Error(String(response.status));
};
/** A fresh page, so nothing of the account stays in memory. */
const restart = () => window.location.assign(href('account/'));

/** Leaves nothing in this browser, because it may be a shared one. */
export async function signOut(): Promise<void> {
  await request('auth/sign-out');
  // In a conflict, the work here is not this learner's to remove.
  if (!api.getState().conflict) await (await openStore()).forget();
  restart();
}

/** Deletes the account and its copy of the work. The work in this browser stays. */
export async function deleteAccount(): Promise<void> {
  await request('auth/delete-user');
  await (await openStore()).leaveAccount();
  restart();
}

/** Decides what happens to work that another account left in this browser. */
export async function resolveConflict(keep: boolean): Promise<void> {
  const store = await openStore();
  if (keep) await store.leaveAccount();
  else await store.forget();
  restart();
}
