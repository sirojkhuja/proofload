import { Component, Suspense, lazy, useEffect, type MouseEvent, type ReactNode } from 'react';
import { AccountLink } from '../account/AccountLink.tsx';
import { Home } from '../home/Home.tsx';
import { catalogue } from './catalogue.ts';
import { current, languages, loadTexts, t } from './language.ts';
import { lessons } from './lessons.ts';
import { rich } from '../ui/rich.tsx';
import { REPO_URL, asset, href, hrefIn, navigate, usePath } from './router.ts';

/** Set only for the old site on GitHub Pages. */
const MOVED_TO = import.meta.env.VITE_MOVED_TO as string | undefined;

/** Loads a page together with the texts that these pages share. */
function withTexts<T>(page: () => Promise<T>): () => Promise<T> {
  return async () => {
    const [module] = await Promise.all([page(), loadTexts('components', 'simulator', 'shared')]);
    return module;
  };
}
const ChallengePage = lazy(withTexts(() => import('../challenge/ChallengePage.tsx')));
const LessonPage = lazy(withTexts(() => import('../lessons/LessonPage.tsx')));
const ProgressPage = lazy(withTexts(() => import('../progress/ProgressPage.tsx')));
const AccountPage = lazy(() => import('../account/AccountPage.tsx'));
const PrivacyPage = lazy(() => import('../account/PrivacyPage.tsx'));
const PlaygroundPage = lazy(withTexts(() => import('../playground/PlaygroundPage.tsx')));

export function Link({
  to,
  className,
  children,
}: {
  to: string;
  className?: string;
  children: ReactNode;
}) {
  const go = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    navigate(to);
  };
  return (
    <a href={href(to)} className={className} onClick={go}>
      {children}
    </a>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page message">
        <h1>{t('Something went wrong')}</h1>
        <p>{t('Your saved work is still in this browser. Reload the page to continue.')}</p>
        <button type="button" className="primary" onClick={() => window.location.reload()}>
          {t('Reload')}
        </button>
      </main>
    );
  }
}

export function App() {
  const path = usePath();
  const id = /^challenges\/([^/]+)$/.exec(path)?.[1];
  const challenge = catalogue.find((c) => c.id === id);
  const lesson = lessons.find((l) => path === `lessons/${l.id}`);
  const title = challenge
    ? `${challenge.title} | Proofload`
    : lesson
      ? `${t(lesson.title)} | Proofload`
      : path === 'playground'
        ? `${t('Playground')} | Proofload`
        : path === 'progress'
          ? `${t('My progress')} | Proofload`
          : path === 'account'
            ? `${t('Account')} | Proofload`
            : path === 'privacy'
              ? `${t('Privacy')} | Proofload`
              : t('Proofload: learn system design by testing it');
  useEffect(() => {
    document.title = title;
  }, [title]);

  return (
    <>
      <a className="skip" href="#main">
        {t('Skip to content')}
      </a>
      <header className="site">
        <Link to="" className="brand">
          <img src={asset('favicon.svg')} alt="" width="28" height="28" />
          <span>Proofload</span>
        </Link>
        <nav aria-label={t('Main')}>
          <Link to="playground/">{t('Playground')}</Link>
          <Link to="progress/">{t('My progress')}</Link>
          <a href={REPO_URL} className="wide-only">
            GitHub
          </a>
        </nav>
        <div className="site-end">
          <AccountLink />
          <Languages path={path} />
        </div>
      </header>
      {MOVED_TO && (
        <p className="moved">
          {rich(
            'Proofload has a new address: <a>open the new site</a>. To take your work with you, export everything on your <b>progress page</b> here and import the file there.',
            {
              a: (text) => (
                <a href={MOVED_TO + hrefIn(current.code, path).slice(asset('').length)}>{text}</a>
              ),
              b: (text) => <Link to="progress/">{text}</Link>,
            },
          )}
        </p>
      )}
      <ErrorBoundary key={path}>
        {challenge ? (
          <Suspense
            fallback={
              <main id="main" className="page message">
                {t('Opening the challenge…')}
              </main>
            }
          >
            <ChallengePage key={challenge.id} id={challenge.id} />
          </Suspense>
        ) : lesson ? (
          <Suspense
            fallback={
              <main id="main" className="page message">
                {t('Opening the lesson…')}
              </main>
            }
          >
            <LessonPage key={lesson.id} lesson={lesson} />
          </Suspense>
        ) : path === 'playground' ? (
          <Suspense
            fallback={
              <main id="main" className="page message">
                {t('Opening the playground…')}
              </main>
            }
          >
            <PlaygroundPage />
          </Suspense>
        ) : path === 'progress' ? (
          <Suspense
            fallback={
              <main id="main" className="page message">
                {t('Opening your progress…')}
              </main>
            }
          >
            <ProgressPage />
          </Suspense>
        ) : path === 'account' || path === 'privacy' ? (
          <Suspense
            fallback={
              <main id="main" className="page message">
                {t('Opening the page…')}
              </main>
            }
          >
            {path === 'account' ? <AccountPage /> : <PrivacyPage />}
          </Suspense>
        ) : path === '' ? (
          <Home />
        ) : (
          <NotFound />
        )}
      </ErrorBoundary>
    </>
  );
}

/** Plain links, because another language is another page. */
function Languages({ path }: { path: string }) {
  return (
    <details className="menu languages">
      <summary>
        <span className="visually-hidden">{t('Language')}: </span>
        {current.info.name}
      </summary>
      <ul className="menu-body">
        {languages.map(({ code, info }) => (
          <li key={code}>
            <a
              href={hrefIn(code, path)}
              lang={info.locale}
              hrefLang={info.locale}
              aria-current={code === current.code ? 'true' : undefined}
            >
              {info.name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

const NotFound = () => (
  <main id="main" className="page message">
    <h1>{t('Page not found')}</h1>
    <p>{t('This address does not lead to a page or challenge.')}</p>
    <Link to="" className="button primary">
      {t('See all challenges')}
    </Link>
  </main>
);
