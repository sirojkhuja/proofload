import { Link } from '../app/App.tsx';
import { catalogue } from '../app/catalogue.ts';
import { current, plural, t } from '../app/language.ts';
import { lessons } from '../app/lessons.ts';
import { REPO_URL } from '../app/router.ts';
import { useProgress } from '../progress/useProgress.ts';
import { StatusIcon } from '../ui/icons.tsx';
import { rich } from '../ui/rich.tsx';
import { LoadRig } from './LoadRig.tsx';

const LEVELS = {
  beginner: t('Beginner'),
  intermediate: t('Intermediate'),
  advanced: t('Advanced'),
};

export function Home() {
  const progress = useProgress();
  return (
    <main id="main">
      <section className="hero">
        <div className="hero-text">
          <h1>{t('Learn system design by testing it')}</h1>
          <p>
            {t(
              'Build an architecture, run traffic through it and see what breaks. Then explain your choices and find out what you missed.',
            )}
          </p>
          <div className="button-row">
            <Link to="challenges/url-shortener" className="button primary">
              {t('Start with a URL shortener')}
            </Link>
            <Link to="playground/" className="button">
              {t('Try your own idea')}
            </Link>
          </div>
          <p className="small">{t('Free and open source. No account needed.')}</p>
        </div>
        <LoadRig />
      </section>

      <section className="band">
        <h2>{t('Challenges')}</h2>
        <ul className="challenge-list">
          {catalogue.map((c) => (
            <li key={c.id}>
              <Link to={`challenges/${c.id}`}>
                <h3>{c.title}</h3>
                <p>{c.summary}</p>
                <p className="small">
                  {plural(
                    c.estimatedMinutes,
                    '{level}, about {n} minute. {topics}.',
                    '{level}, about {n} minutes. {topics}.',
                    { level: LEVELS[c.difficulty], topics: c.topics.join(', ') },
                  )}
                </p>
                {progress?.passed.has(c.id) ? (
                  <p className="row badge">
                    <StatusIcon status="pass" /> {t('You passed this')}
                  </p>
                ) : (
                  progress?.started.has(c.id) && <p className="badge">{t('In progress')}</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
        <p>
          {rich('Is a topic missing? You can <a>write a challenge</a> without changing any code.', {
            a: (text) => <a href={`${REPO_URL}/blob/main/docs/authoring/README.md`}>{text}</a>,
          })}
        </p>
      </section>

      <section className="band">
        <h2>{t('Short lessons')}</h2>
        <p>
          {t(
            'One idea each, with an experiment you can change. Read them before or after a challenge.',
          )}
        </p>
        <ol className="lesson-list">
          {lessons.map((l) => (
            <li key={l.id}>
              <Link to={`lessons/${l.id}/`}>{t(l.title)}</Link>
              {progress?.lessons.has(l.id) && (
                <span className="badge inline"> · {t('Finished')}</span>
              )}
              <span>{t(l.summary)}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="band playground-band">
        <h2>{t('Playground')}</h2>
        <p>
          {t(
            'Draw any system you like from 16 components, choose the traffic, break parts of it and see what happens. Send it to someone with a link.',
          )}
        </p>
        <Link to="playground/" className="button primary">
          {t('Open the playground')}
        </Link>
      </section>

      <section className="band how">
        <h2>{t('How a challenge works')}</h2>
        <ol>
          <li>
            <h3>{t('Predict')}</h3>
            <p>{t('Read the brief and say what you expect to break.')}</p>
          </li>
          <li>
            <h3>{t('Build')}</h3>
            <p>{t('Add components, connect them and choose their size.')}</p>
          </li>
          <li>
            <h3>{t('Test')}</h3>
            <p>
              {t(
                'Run normal traffic, peak traffic and failures. Watch requests move and queues grow.',
              )}
            </p>
          </li>
          <li>
            <h3>{t('Explain')}</h3>
            <p>{t('Answer three short questions about your choices.')}</p>
          </li>
          <li>
            <h3>{t('Review')}</h3>
            <p>{t('See what the evidence says, compare other valid designs and try again.')}</p>
          </li>
        </ol>
      </section>

      <footer className="band">
        <p>
          {rich(
            'Proofload is a learning model, not a capacity planning tool. Its simulator comes from <a>LoadSketch</a> by Minchen Lee.',
            { a: (text) => <a href="https://github.com/minchenlee/loadsketch">{text}</a> },
          )}
        </p>
        <p>
          <a href={REPO_URL}>{t('Source code and contributing guide on GitHub')}</a>
          {' · '}
          <Link to="privacy/">{t('Privacy')}</Link>
        </p>
        <p>
          {!current.info.reviewed &&
            `${t('This translation was written by AI, and no native speaker has checked it yet.')} `}
          <a href={`${REPO_URL}/blob/main/docs/translating/README.md`}>
            {t('Improve a translation or add your language')}
          </a>
        </p>
      </footer>
    </main>
  );
}
