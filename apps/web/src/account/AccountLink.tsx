import { Link } from '../app/App.tsx';
import { t } from '../app/language.ts';
import { useAccount } from './account.ts';

/** Shown only where accounts exist. */
export function AccountLink() {
  const user = useAccount((a) => a.user);
  const conflict = useAccount((a) => a.conflict);
  const offered = useAccount((a) => a.providers.length > 0);
  if (!offered && !user) return null;
  return (
    <Link to="account/" className="account-link">
      <svg className="icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20a7.5 7.5 0 0 1 15 0" />
      </svg>
      <span>{!user ? t('Sign in') : conflict ? t('Finish signing in') : t('Account')}</span>
    </Link>
  );
}
