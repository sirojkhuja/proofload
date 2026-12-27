import { use, useMemo, useState } from 'react';
import { localize, type Lesson } from '@proofload/challenge-schema';
import { METRICS } from '@proofload/domain';
import { Link } from '../app/App.tsx';
import { catalogue } from '../app/catalogue.ts';
import { loadTexts, plural, showMetric, t } from '../app/language.ts';
import { lessons } from '../app/lessons.ts';
import { navigate } from '../app/router.ts';
import { store } from '../app/store.ts';
import { toHash } from '../playground/share.ts';
import { StatusIcon } from '../ui/icons.tsx';

export default function LessonPage({ lesson: english }: { lesson: Lesson }) {
  use(loadTexts(`lessons/${english.id}`));
  const lesson = useMemo(() => localize(english, t), [english]);
  const next = lessons.find((l) => l.order === lesson.order + 1);
  return (
    <main id="main" className="lesson">
      <header>
        <p className="small">
          {plural(
            lesson.minutes,
            'Lesson {order} of {total}, about {n} minute',
            'Lesson {order} of {total}, about {n} minutes',
            { order: lesson.order, total: lessons.length },
          )}
        </p>
        <h1>{lesson.title}</h1>
        <p className="lead">{lesson.summary}</p>
      </header>
      {lesson.sections.map((s) => (
        <section key={s.heading}>
          <h2>{s.heading}</h2>
          {s.paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </section>
      ))}
      <Experiment experiment={lesson.experiment} />
      <Question lesson={lesson} />
      <section>
        <h2>{t('Use it')}</h2>
        <ul className="lesson-links">
          {lesson.challenges.map((id) => {
            const challenge = catalogue.find((c) => c.id === id);
            return (
              challenge && (
                <li key={id}>
                  <Link to={`challenges/${id}/`}>{challenge.title}</Link>
                  <span className="small">{challenge.summary}</span>
                </li>
              )
            );
          })}
        </ul>
        {next && (
          <p>
            {t('Next lesson:')} <Link to={`lessons/${next.id}/`}>{t(next.title)}</Link>
          </p>
        )}
      </section>
    </main>
  );
}

function Experiment({ experiment }: { experiment: Lesson['experiment'] }) {
  const { before, after, traffic } = experiment;
  const keys = [...new Set([...before.measured, ...after.measured].map((m) => m.metric))];
  const cell = (variant: typeof before, key: (typeof keys)[number]) => {
    const find = (metric: typeof key) => variant.measured.find((m) => m.metric === metric);
    // Without replacement answers, every successful answer is a complete one.
    const found = find(key) ?? (key === 'full_answer_rate' ? find('success_rate') : undefined);
    return found ? showMetric({ key, value: found.value }) : t('No queue');
  };
  const open = async ({ title, design }: typeof before) =>
    navigate(`playground/${await toHash({ title, design, traffic })}`);
  return (
    <section>
      <h2>{t('See it happen')}</h2>
      <p>{experiment.intro}</p>
      <div className="table-scroll">
        <table>
          <caption>{t('Measured in the simulator')}</caption>
          <thead>
            <tr>
              <td />
              <th scope="col">{before.title}</th>
              <th scope="col">{after.title}</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key}>
                <th scope="row">{t(METRICS[key].label)}</th>
                <td>{cell(before, key)}</td>
                <td>{cell(after, key)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>{experiment.conclusion}</p>
      <div className="button-row">
        {[before, after].map((v) => (
          <button key={v.title} type="button" onClick={() => void open(v)}>
            {t('Try “{title}” in the playground', { title: v.title })}
          </button>
        ))}
      </div>
    </section>
  );
}

function Question({ lesson: { id, question } }: { lesson: Lesson }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const answer = question.options.find((o) => o.id === chosen);
  return (
    <section>
      <h2>{t('Check yourself')}</h2>
      <fieldset className="choices">
        <legend>{question.prompt}</legend>
        {question.options.map((o) => (
          <label key={o.id} className="check">
            <input
              type="radio"
              name="lesson-question"
              checked={o.id === chosen}
              onChange={() => {
                setChosen(o.id);
                // Without storage the lesson still works, it is just not marked.
                if (o.correct) {
                  store.finishLesson(id).then(
                    () => setFinished(true),
                    () => {},
                  );
                }
              }}
            />
            {o.label}
          </label>
        ))}
      </fieldset>
      <div role="status">
        {answer && (
          <p className="row">
            <StatusIcon status={answer.correct ? 'pass' : 'fail'} />
            <span>
              <strong>{answer.correct ? t('Correct.') : t('Not quite.')}</strong>{' '}
              {answer.explanation}
              {finished && ` ${t('This lesson is marked as finished.')}`}
            </span>
          </p>
        )}
      </div>
    </section>
  );
}
