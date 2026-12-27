import { Link } from '../app/App.tsx';
import { catalogue } from '../app/catalogue.ts';
import { lessons } from '../app/lessons.ts';
import { REPO_URL } from '../app/router.ts';
import { LoadRig } from './LoadRig.tsx';

export function Home() {
  return (
    <main id="main">
      <section className="hero">
        <div className="hero-text">
          <h1>Learn system design by testing it</h1>
          <p>
            Build an architecture, run traffic through it and see what breaks. Then explain your
            choices and find out what you missed.
          </p>
          <div className="button-row">
            <Link to="challenges/url-shortener" className="button primary">
              Start with a URL shortener
            </Link>
            <Link to="playground/" className="button">
              Try your own idea
            </Link>
          </div>
          <p className="small">Free and open source. No account needed.</p>
        </div>
        <LoadRig />
      </section>

      <section className="band">
        <h2>Challenges</h2>
        <ul className="challenge-list">
          {catalogue.map((c) => (
            <li key={c.id}>
              <Link to={`challenges/${c.id}`}>
                <h3>{c.title}</h3>
                <p>{c.summary}</p>
                <p className="small">
                  {c.difficulty[0].toUpperCase() + c.difficulty.slice(1)}, about{' '}
                  {c.estimatedMinutes} minutes. {c.topics.join(', ')}.
                </p>
              </Link>
            </li>
          ))}
        </ul>
        <p>
          Is a topic missing? You can{' '}
          <a href={`${REPO_URL}/blob/main/docs/authoring/README.md`}>write a challenge</a> without
          changing any code.
        </p>
      </section>

      <section className="band">
        <h2>Short lessons</h2>
        <p>
          One idea each, with an experiment you can change. Read them before or after a challenge.
        </p>
        <ol className="lesson-list">
          {lessons.map((l) => (
            <li key={l.id}>
              <Link to={`lessons/${l.id}/`}>{l.title}</Link>
              <span>{l.summary}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="band playground-band">
        <h2>Playground</h2>
        <p>
          Draw any system you like from 16 components, choose the traffic, break parts of it and see
          what happens. Send it to someone with a link.
        </p>
        <Link to="playground/" className="button primary">
          Open the playground
        </Link>
      </section>

      <section className="band how">
        <h2>How a challenge works</h2>
        <ol>
          <li>
            <h3>Predict</h3>
            <p>Read the brief and say what you expect to break.</p>
          </li>
          <li>
            <h3>Build</h3>
            <p>Add components, connect them and choose their size.</p>
          </li>
          <li>
            <h3>Test</h3>
            <p>
              Run normal traffic, peak traffic and failures. Watch requests move and queues grow.
            </p>
          </li>
          <li>
            <h3>Explain</h3>
            <p>Answer three short questions about your choices.</p>
          </li>
          <li>
            <h3>Review</h3>
            <p>See what the evidence says, compare other valid designs and try again.</p>
          </li>
        </ol>
      </section>

      <footer className="band">
        <p>
          Proofload is a learning model, not a capacity planning tool. Its simulator comes from{' '}
          <a href="https://github.com/minchenlee/loadsketch">LoadSketch</a> by Minchen Lee.
        </p>
        <p>
          <a href={REPO_URL}>Source code and contributing guide on GitHub</a>
        </p>
      </footer>
    </main>
  );
}
