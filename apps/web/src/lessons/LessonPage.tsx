import { useState } from 'react';
import type { Lesson } from '@proofload/challenge-schema';
import { METRICS, formatMetric } from '@proofload/domain';
import { Link } from '../app/App.tsx';
import { catalogue } from '../app/catalogue.ts';
import { lessons } from '../app/lessons.ts';
import { navigate } from '../app/router.ts';
import { toHash } from '../playground/share.ts';
import { StatusIcon } from '../ui/icons.tsx';

export default function LessonPage({ lesson }: { lesson: Lesson }) {
  const next = lessons.find((l) => l.order === lesson.order + 1);
  return (
    <main id="main" className="lesson">
      <header>
        <p className="small">
          Lesson {lesson.order} of {lessons.length}, about {lesson.minutes} minutes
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
      <Question question={lesson.question} />
      <section>
        <h2>Use it</h2>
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
            Next lesson: <Link to={`lessons/${next.id}/`}>{next.title}</Link>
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
    return found ? formatMetric({ key, value: found.value }) : 'No queue';
  };
  const open = async ({ title, design }: typeof before) =>
    navigate(`playground/${await toHash({ title, design, traffic })}`);
  return (
    <section>
      <h2>See it happen</h2>
      <p>{experiment.intro}</p>
      <div className="table-scroll">
        <table>
          <caption>Measured in the simulator</caption>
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
                <th scope="row">{METRICS[key].label}</th>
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
            Try “{v.title}” in the playground
          </button>
        ))}
      </div>
    </section>
  );
}

function Question({ question }: { question: Lesson['question'] }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const answer = question.options.find((o) => o.id === chosen);
  return (
    <section>
      <h2>Check yourself</h2>
      <fieldset className="choices">
        <legend>{question.prompt}</legend>
        {question.options.map((o) => (
          <label key={o.id} className="check">
            <input
              type="radio"
              name="lesson-question"
              checked={o.id === chosen}
              onChange={() => setChosen(o.id)}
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
              <strong>{answer.correct ? 'Correct.' : 'Not quite.'}</strong> {answer.explanation}
            </span>
          </p>
        )}
      </div>
    </section>
  );
}
