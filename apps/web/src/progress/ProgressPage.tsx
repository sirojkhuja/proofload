import { useCallback, useEffect, useState } from 'react';
import { PLAYGROUND_PREFIX, type Attempt, type Progress } from '@proofload/persistence';
import { Link } from '../app/App.tsx';
import { catalogue } from '../app/catalogue.ts';
import { current, plural, t } from '../app/language.ts';
import { lessons } from '../app/lessons.ts';
import { store } from '../app/store.ts';
import { useReceivedWork } from '../app/work.ts';
import { StatusIcon } from '../ui/icons.tsx';
import { Backup } from './Backup.tsx';

const RECENT = 15;
const nothing: Progress = {
  started: new Set(),
  passed: new Set(),
  lessons: new Set(),
  designs: 0,
};

export default function ProgressPage() {
  const [saved, setSaved] = useState<{ progress: Progress; attempts: Attempt[] } | null>(null);
  const [blocked, setBlocked] = useState(false);
  const load = useCallback(async () => {
    try {
      const [progress, attempts] = await Promise.all([store.progress(), store.listAllAttempts()]);
      setSaved({ progress, attempts });
    } catch {
      setBlocked(true);
      setSaved({ progress: nothing, attempts: [] });
    }
  }, []);
  useEffect(() => void load(), [load]);
  useReceivedWork(() => void load());

  if (!saved) {
    return (
      <main id="main" className="page message" aria-busy="true">
        <p>{t('Opening your progress…')}</p>
      </main>
    );
  }
  const { progress, attempts } = saved;
  const count = (id: string) => attempts.filter((a) => a.challengeId === id).length;
  return (
    <main id="main" className="lesson">
      <header>
        <h1>{t('My progress')}</h1>
        <p className="lead">
          {t('{passed} of {challenges} challenges passed, {done} of {lessons} lessons finished.', {
            passed: catalogue.filter((c) => progress.passed.has(c.id)).length,
            challenges: catalogue.length,
            done: lessons.filter((l) => progress.lessons.has(l.id)).length,
            lessons: lessons.length,
          })}
        </p>
        {blocked && (
          <p role="alert">{t('Your browser does not let this site save or read your work.')}</p>
        )}
      </header>

      <section>
        <h2>{t('Challenges')}</h2>
        <ul className="progress-list">
          {catalogue.map((c) => {
            const passed = progress.passed.has(c.id);
            const started = progress.started.has(c.id);
            const tests = count(c.id);
            return (
              <li key={c.id}>
                <Mark done={passed} />
                <Link to={`challenges/${c.id}/`}>{c.title}</Link>
                <span className="small">
                  {passed ? t('Passed') : started ? t('In progress') : t('Not started')}
                  {tests > 0 && ` · ${plural(tests, '{n} saved test', '{n} saved tests')}`}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2>{t('Short lessons')}</h2>
        <ul className="progress-list">
          {lessons.map((l) => (
            <li key={l.id}>
              <Mark done={progress.lessons.has(l.id)} />
              <Link to={`lessons/${l.id}/`}>{t(l.title)}</Link>
              <span className="small">
                {progress.lessons.has(l.id) ? t('Finished') : t('Not finished')}
              </span>
            </li>
          ))}
        </ul>
        <p className="small">{t('A lesson is finished when you answer its question correctly.')}</p>
      </section>

      <section>
        <h2>{t('Latest tests')}</h2>
        {attempts.length === 0 ? (
          <p>{t('Your tests appear here after you run them.')}</p>
        ) : (
          <ul className="progress-list">
            {attempts.slice(0, RECENT).map((a) => (
              <Test key={a.id} attempt={a} />
            ))}
          </ul>
        )}
        {progress.designs > 0 && (
          <p>
            <Link to="playground/">
              {plural(
                progress.designs,
                'Open your {n} design in the playground',
                'Open your {n} designs in the playground',
              )}
            </Link>
          </p>
        )}
      </section>

      <Backup onChange={load} />
    </main>
  );
}

const Mark = ({ done }: { done: boolean }) =>
  done ? <StatusIcon status="pass" /> : <span className="open-mark" />;

function Test({ attempt }: { attempt: Attempt }) {
  const free = attempt.challengeId.startsWith(PLAYGROUND_PREFIX);
  const challenge = catalogue.find((c) => c.id === attempt.challengeId);
  const when = new Date(attempt.createdAt).toLocaleString(current.info.locale, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const result = free
    ? t('Playground')
    : attempt.outcome.passed
      ? t('Passed')
      : t('Targets missed');
  return (
    <li>
      {free ? (
        <span className="open-mark" />
      ) : (
        <StatusIcon status={attempt.outcome.passed ? 'pass' : 'fail'} />
      )}
      <span>{challenge?.title ?? attempt.document.title}</span>
      <span className="small">{`${result} · ${when}`}</span>
    </li>
  );
}
