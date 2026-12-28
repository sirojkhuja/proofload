import { useState } from 'react';
import { Link } from '../app/App.tsx';
import { t } from '../app/language.ts';
import {
  deleteAccount,
  resolveConflict,
  signIn,
  signOut,
  syncNow,
  useAccount,
  type Provider,
} from './account.ts';
import { rich } from '../ui/rich.tsx';

const SYNC = {
  idle: '',
  busy: t('Saving to your account…'),
  saved: t('Everything is saved in your account.'),
  failed: t('Your account could not be reached. Your work is still saved in this browser.'),
  full: t('Your account is full. Delete designs you no longer need, then try again.'),
};

export default function AccountPage() {
  const loaded = useAccount((a) => a.loaded);
  const user = useAccount((a) => a.user);
  const conflict = useAccount((a) => a.conflict);
  return (
    <main id="main" className="lesson">
      <header>
        <h1>{user ? t('Your account') : t('Sign in')}</h1>
      </header>
      {!loaded ? (
        <p aria-busy="true">{t('Looking for your account…')}</p>
      ) : !user ? (
        <SignIn />
      ) : conflict ? (
        <Conflict email={user.email} />
      ) : (
        <SignedIn />
      )}
    </main>
  );
}

function useAction() {
  const [state, setState] = useState<'ready' | 'busy' | 'failed'>('ready');
  const run = (action: () => Promise<void>) => {
    setState('busy');
    action().catch(() => setState('failed'));
  };
  return { busy: state === 'busy', failed: state === 'failed', run };
}

const Failed = () => <p role="alert">{t('That did not work. Please try again.')}</p>;

function SignIn() {
  const providers = useAccount((a) => a.providers);
  const { busy, failed, run } = useAction();
  const [refused] = useState(() => new URLSearchParams(window.location.search).has('error'));
  if (providers.length === 0) {
    return <p>{t('Accounts are not available here. Your work is saved in this browser.')}</p>;
  }
  const button = (provider: Provider, label: string) =>
    providers.includes(provider) && (
      <button type="button" disabled={busy} onClick={() => run(() => signIn(provider))}>
        {label}
      </button>
    );
  return (
    <section>
      <p className="lead">
        {t(
          'An account is optional. It keeps your designs, answers, tests and progress the same on every device.',
        )}
      </p>
      {refused && !busy && <p role="alert">{t('You were not signed in. Please try again.')}</p>}
      {failed && <Failed />}
      <div className="button-row">
        {button('github', t('Continue with GitHub'))}
        {button('google', t('Continue with Google'))}
      </div>
      <p>{t('The work that is already in this browser is added to your account.')}</p>
      <p className="small">
        {rich(
          'We store your name, your email address and your work. Read more about <a>privacy</a>.',
          { a: (text) => <Link to="privacy/">{text}</Link> },
        )}
      </p>
    </section>
  );
}

function SignedIn() {
  const user = useAccount((a) => a.user)!;
  const sync = useAccount((a) => a.sync);
  const { busy, failed, run } = useAction();
  const [confirm, setConfirm] = useState<'sign-out' | 'delete' | null>(null);
  const leave = async () => {
    if (await syncNow()) await signOut();
    else {
      setConfirm('sign-out');
      throw new Error('not saved');
    }
  };
  return (
    <>
      <section>
        <p className="lead">
          {rich(
            'Signed in as <b>{name}</b> ({email}).',
            { b: (text) => <strong>{text}</strong> },
            {
              name: user.name,
              email: user.email,
            },
          )}
        </p>
        <p role="status">{SYNC[sync]}</p>
        {(sync === 'failed' || sync === 'full') && (
          <div className="button-row">
            <button type="button" onClick={() => void syncNow()}>
              {t('Try again')}
            </button>
          </div>
        )}
        <p>
          <Link to="progress/">{t('See your progress')}</Link>
        </p>
      </section>
      <section>
        <h2>{t('Sign out')}</h2>
        <p>{t('Your work stays in your account and is removed from this browser.')}</p>
        {confirm === 'sign-out' ? (
          <div className="confirm">
            <p role="alert">
              {t(
                'Your latest changes are not in your account yet. If you sign out, you lose them.',
              )}
            </p>
            <div className="button-row">
              <button type="button" className="danger" disabled={busy} onClick={() => run(signOut)}>
                {t('Sign out and lose them')}
              </button>
              <button type="button" onClick={() => setConfirm(null)}>
                {t('Stay signed in')}
              </button>
            </div>
          </div>
        ) : (
          <div className="button-row">
            <button type="button" disabled={busy} onClick={() => run(leave)}>
              {t('Sign out')}
            </button>
          </div>
        )}
      </section>
      <section>
        <h2>{t('Delete your account')}</h2>
        <p>
          {t(
            'This deletes your name, email address and saved work from our server at once. The work in this browser stays.',
          )}
        </p>
        {confirm === 'delete' ? (
          <div className="confirm">
            <p>{t('Delete your account? This cannot be undone.')}</p>
            <div className="button-row">
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() => run(deleteAccount)}
              >
                {t('Delete my account')}
              </button>
              <button type="button" onClick={() => setConfirm(null)}>
                {t('Keep my account')}
              </button>
            </div>
          </div>
        ) : (
          <div className="button-row">
            <button type="button" className="danger" onClick={() => setConfirm('delete')}>
              {t('Delete my account')}
            </button>
          </div>
        )}
        {failed && confirm !== 'sign-out' && <Failed />}
      </section>
    </>
  );
}

function Conflict({ email }: { email: string }) {
  const { busy, failed, run } = useAction();
  return (
    <section>
      <p role="alert">
        {t(
          'This browser still has work from another account. Decide what happens to it before you continue as {email}.',
          { email },
        )}
      </p>
      <div className="button-row">
        <button type="button" disabled={busy} onClick={() => run(() => resolveConflict(true))}>
          {t('It is mine, add it to this account')}
        </button>
        <button type="button" disabled={busy} onClick={() => run(() => resolveConflict(false))}>
          {t('Remove it from this browser')}
        </button>
        <button type="button" disabled={busy} onClick={() => run(signOut)}>
          {t('Sign out')}
        </button>
      </div>
      {failed && <Failed />}
    </section>
  );
}
