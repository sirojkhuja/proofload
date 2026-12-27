import { Component, Suspense, lazy, useEffect, type MouseEvent, type ReactNode } from 'react';
import { Home } from '../home/Home.tsx';
import { catalogue } from './catalogue.ts';
import { lessons } from './lessons.ts';
import { REPO_URL, href, navigate, usePath } from './router.ts';

const ChallengePage = lazy(() => import('../challenge/ChallengePage.tsx'));
const LessonPage = lazy(() => import('../lessons/LessonPage.tsx'));
const PlaygroundPage = lazy(() => import('../playground/PlaygroundPage.tsx'));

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
        <h1>Something went wrong</h1>
        <p>Your saved work is still in this browser. Reload the page to continue.</p>
        <button type="button" className="primary" onClick={() => window.location.reload()}>
          Reload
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
      ? `${lesson.title} | Proofload`
      : path === 'playground'
        ? 'Playground | Proofload'
        : 'Proofload: learn system design by testing it';
  useEffect(() => {
    document.title = title;
  }, [title]);

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="site">
        <Link to="" className="brand">
          <img src={href('favicon.svg')} alt="" width="28" height="28" />
          Proofload
        </Link>
        <nav aria-label="Main">
          <Link to="playground/">Playground</Link>
          <a href={REPO_URL}>GitHub</a>
        </nav>
      </header>
      <ErrorBoundary key={path}>
        {challenge ? (
          <Suspense
            fallback={
              <main id="main" className="page message">
                Opening the challenge…
              </main>
            }
          >
            <ChallengePage key={challenge.id} id={challenge.id} />
          </Suspense>
        ) : lesson ? (
          <Suspense
            fallback={
              <main id="main" className="page message">
                Opening the lesson…
              </main>
            }
          >
            <LessonPage key={lesson.id} lesson={lesson} />
          </Suspense>
        ) : path === 'playground' ? (
          <Suspense
            fallback={
              <main id="main" className="page message">
                Opening the playground…
              </main>
            }
          >
            <PlaygroundPage />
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

const NotFound = () => (
  <main id="main" className="page message">
    <h1>Page not found</h1>
    <p>This address does not lead to a page or challenge.</p>
    <Link to="" className="button primary">
      See all challenges
    </Link>
  </main>
);
