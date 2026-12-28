import type { ReactNode } from 'react';
import { REPO_URL } from '../app/router.ts';
import { t } from '../app/language.ts';
import { rich } from '../ui/rich.tsx';

export default function PrivacyPage() {
  return (
    <main id="main" className="lesson">
      <header>
        <h1>{t('Privacy')}</h1>
        <p className="lead">
          {t(
            'Proofload has no advertising and no visitor tracking. You can use all of it without an account.',
          )}
        </p>
      </header>
      <Part title={t('Without an account')}>
        <p>
          {t(
            'Your designs, answers and test results are saved in your browser. They are not sent to us. The company that hosts the site sees technical data of each visit, such as your IP address.',
          )}
        </p>
      </Part>
      <Part title={t('With an account')}>
        <p>{t('Our server stores:')}</p>
        <ul>
          <li>{t('your name and email address, from GitHub or Google')}</li>
          <li>{t('your account number there, so we recognise you when you sign in again')}</li>
          <li>{t('your designs, answers, test results, saved reviews and progress')}</li>
          <li>{t('when you signed in')}</li>
        </ul>
        <p>
          {t(
            'We do not get your password, and we do not keep access to your GitHub or Google account. We use your email address only to recognise your account. We do not sell or share your data.',
          )}
        </p>
        <p>
          {t(
            'The site runs on Vercel. The database is on Neon, in Frankfurt, Germany. The people who maintain Proofload can technically read what is stored there.',
          )}
        </p>
        <p>
          {t(
            'One cookie keeps you signed in for up to 7 days after your last visit. A second one exists only while you sign in.',
          )}
        </p>
      </Part>
      <Part title={t('AI reviews')}>
        <p>
          {t(
            'A review is optional and uses your own Anthropic API key. Your design, results and answers go straight from your browser to Anthropic. Your key stays in memory until you close the page, and we never receive it.',
          )}
        </p>
      </Part>
      <Part title={t('See or delete your data')}>
        <p>
          {t(
            'Export everything on your progress page. Delete your account on the account page: this removes your data from the database at once. Neon can keep it in its backups for a short time after that.',
          )}
        </p>
        <p>
          {rich(
            'Do you have a question or found a problem? <a>Write to us on GitHub</a>. Do not put private information in a public issue.',
            {
              a: (text) => <a href={`${REPO_URL}/issues/new/choose`}>{text}</a>,
            },
          )}
        </p>
      </Part>
    </main>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2>{title}</h2>
    {children}
  </section>
);
