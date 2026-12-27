import { t } from '../app/language.ts';
import { useWorkspace } from './workspace.ts';

export function Explain() {
  const { challenge } = useWorkspace((w) => w.pack);
  const answers = useWorkspace((w) => w.answers);
  const answer = useWorkspace((w) => w.answer);
  const setStep = useWorkspace((w) => w.setStep);
  const tested = useWorkspace((w) => !!w.result);
  const prediction = useWorkspace((w) => w.prediction);
  const predicted = challenge.prediction.options.find((o) => o.id === prediction);
  return (
    <>
      <h2>{t('Explain your design')}</h2>
      <p>
        {t(
          'A sentence or two for each is enough. Writing it down is how you find the parts you are not sure about.',
        )}
      </p>
      {!tested && (
        <p className="notice">{t('Run the tests first, so you have results to refer to.')}</p>
      )}
      {predicted && (
        <p className="small">
          {t('Before you started, you predicted: “{prediction}”.', { prediction: predicted.label })}
        </p>
      )}
      {challenge.questions.map((q) => (
        <div className="field" key={q.id}>
          <label htmlFor={`answer-${q.id}`}>{q.prompt}</label>
          {q.help && (
            <p className="small" id={`help-${q.id}`}>
              {q.help}
            </p>
          )}
          <textarea
            id={`answer-${q.id}`}
            rows={5}
            maxLength={2000}
            value={answers[q.id] ?? ''}
            aria-describedby={q.help ? `help-${q.id}` : undefined}
            onChange={(e) => answer(q.id, e.target.value)}
          />
        </div>
      ))}
      <button type="button" className="primary" onClick={() => setStep('review')}>
        {t('Go to the review')}
      </button>
    </>
  );
}
