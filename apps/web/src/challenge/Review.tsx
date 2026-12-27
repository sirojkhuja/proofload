import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ANTHROPIC, ReviewError, reviewDesign, type ReviewProvider } from '@proofload/ai-review';
import type { Solution } from '@proofload/challenge-schema';
import type { EvidenceItem } from '@proofload/domain';
import { buildEvidenceRegistry, designCost } from '@proofload/evaluator';
import type { ReviewReport, ReviewResponse } from '@proofload/review-contracts';
import { current, isEnglish, language, nameOf, plural, showMetric, t } from '../app/language.ts';
import { requirementLabel } from './AttemptComparison.tsx';
import { evaluateDesign } from './compare.ts';
import { reviewSession } from './review-session.ts';
import { Verdict } from './Test.tsx';
import { isStale, useWorkspace, useWorkspaceApi } from './workspace.ts';

export function Review() {
  const result = useWorkspace((w) => w.result);
  const stale = useWorkspace(isStale);
  const setStep = useWorkspace((w) => w.setStep);
  const free = useWorkspace((w) => !!w.traffic);
  if (!result || stale) {
    return (
      <>
        <h2>{t('Review@@step')}</h2>
        <p>
          {result
            ? free
              ? t(
                  'Your design or traffic has changed since the last test. Test it again to get a review of the current version.',
                )
              : t(
                  'Your design has changed since the last test. Test it again to get a review of the current version.',
                )
            : t('Test your design first. The review is based on the results.')}
        </p>
        <button type="button" className="primary" onClick={() => setStep('test')}>
          {t('Go to the tests')}
        </button>
      </>
    );
  }
  return (
    <>
      <h2>{t('Review@@step')}</h2>
      {!free && <Verdict />}
      <SelfCheck />
      <AiReview />
      {!free && <Solutions />}
    </>
  );
}

/** Works without AI: the learner compares their own answers with the rubric. */
function SelfCheck() {
  const { rubric, challenge } = useWorkspace((w) => w.pack);
  const answers = useWorkspace((w) => w.answers);
  const setStep = useWorkspace((w) => w.setStep);
  const free = useWorkspace((w) => !!w.traffic);
  const missing = challenge.questions.filter((q) => !answers[q.id]?.trim());
  return (
    <section>
      <h3>{t('Check your reasoning')}</h3>
      {missing.length > 0 ? (
        <>
          <p>
            {free
              ? plural(
                  missing.length,
                  'Answer the last question to compare your reasoning with a strong answer.',
                  'Answer {n} more questions to compare your reasoning with a strong answer.',
                )
              : plural(
                  missing.length,
                  'Answer the last question to compare your reasoning and unlock the example solutions.',
                  'Answer {n} more questions to compare your reasoning and unlock the example solutions.',
                )}
          </p>
          <button type="button" onClick={() => setStep('explain')}>
            {t('Answer the questions')}
          </button>
        </>
      ) : (
        <>
          <p>{t('Compare what you wrote with what a strong answer shows.')}</p>
          {rubric.items.map((item) => {
            const questions = challenge.questions.filter((q) => q.rubricItemIds.includes(item.id));
            return (
              <details key={item.id}>
                <summary>{item.title}</summary>
                {questions.map((q) => (
                  <blockquote key={q.id}>{answers[q.id]}</blockquote>
                ))}
                <p>
                  <strong>{t('A strong answer:')}</strong> {item.strongAnswer}
                </p>
                <p>
                  <strong>{t('Watch out for:')}</strong> {item.watchFor}
                </p>
              </details>
            );
          })}
        </>
      )}
    </section>
  );
}

function AiReview() {
  const api = useWorkspaceApi();
  const pack = useWorkspace((w) => w.pack);
  const design = useWorkspace((w) => w.document.design);
  const result = useWorkspace((w) => w.result)!;
  const answers = useWorkspace((w) => w.answers);
  const review = useWorkspace((w) => w.review);
  const title = useWorkspace((w) => w.document.title);
  const { traffic } = result;
  const answered = pack.challenge.questions.some((q) => answers[q.id]?.trim());
  const [connected, setConnected] = useState(() => reviewSession.get() !== null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [example, setExample] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const evidence = useMemo(
    () => buildEvidenceRegistry({ pack, design, answers, ...result, language }),
    [pack, design, answers, result],
  );

  const start = async (provider: ReviewProvider) => {
    const mine = new AbortController();
    controller.current = mine;
    setBusy(true);
    setError(null);
    try {
      const { report } = await reviewDesign(
        provider,
        {
          pack,
          // The reviewer sees the names that the learner sees.
          design: {
            ...design,
            nodes: design.nodes.map((n) => ({ ...n, label: nameOf(n) })),
          },
          answers,
          evidence,
          outcome: result.outcome,
          ...(traffic ? { own: { title, traffic } } : {}),
          ...(isEnglish
            ? {}
            : {
                language: {
                  name: current.info.englishName,
                  number: language.number,
                  decimalComma: language.decimalComma,
                },
              }),
        },
        { designHash: result.designHash, engineVersion: result.runs[0]?.engineVersion ?? '' },
        { signal: mine.signal },
      );
      // The learner may have changed the design while the review was being written.
      if (api.getState().result === result) {
        api.getState().setReview(report);
        requestAnimationFrame(() => heading.current?.focus());
      }
    } catch (failure) {
      if (!(failure instanceof ReviewError)) {
        setError(t('The review could not be completed. Your design and results are safe.'));
      } else if (failure.code !== 'cancelled') {
        setError(t(failure.message));
        if (failure.code === 'invalid_key') {
          reviewSession.clear();
          setConnected(false);
        }
      }
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem('api-key') as HTMLInputElement;
    const key = input.value.trim();
    input.value = '';
    if (!key) return;
    setConnected(true);
    setBusy(true);
    void reviewSession.start(key).then(start, () => {
      setBusy(false);
      setConnected(false);
      setError(t('The AI review could not be loaded. Check your connection and try again.'));
    });
  };

  return (
    <section>
      <h3 ref={heading} tabIndex={-1}>
        {t('AI review')}
      </h3>
      {review && <Report review={review} evidence={evidence} />}
      <p role="alert" className="error">
        {error}
      </p>
      {busy ? (
        <div className="running">
          <p role="status">{t('Reviewing your design. This can take a minute.')}</p>
          <progress aria-label={t('Reviewing')} />
          <button type="button" onClick={() => controller.current?.abort()}>
            {t('Cancel')}
          </button>
        </div>
      ) : !answered ? (
        <p>{t('Answer at least one question to get an AI review of your reasoning.')}</p>
      ) : connected ? (
        <div className="button-row">
          <button
            type="button"
            className={review ? '' : 'primary'}
            onClick={() => {
              const provider = reviewSession.get();
              if (provider) void start(provider);
              else setConnected(false);
            }}
          >
            {review ? t('Review again') : t('Get a review')}
          </button>
          <button
            type="button"
            onClick={() => {
              reviewSession.clear();
              setConnected(false);
            }}
          >
            {t('Forget my key')}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="key-form" autoComplete="off">
          <p>
            {t(
              'An AI reviewer can assess your answers against your results. It uses your own {provider} API key, and {provider} charges your account for each review.',
              { provider: ANTHROPIC.name },
            )}
          </p>
          <details open>
            <summary>{t('What happens to your key and your work')}</summary>
            <ul>
              <li>
                {traffic
                  ? t(
                      'Your design, traffic, test results and answers go straight from this browser to {host}. Proofload has no server that sees them.',
                      { host: ANTHROPIC.host },
                    )
                  : t(
                      'Your design, test results, answers and the challenge rubric go straight from this browser to {host}. Proofload has no server that sees them.',
                      { host: ANTHROPIC.host },
                    )}
              </li>
              <li>
                {t(
                  'Your key stays in this tab’s memory. It is not saved, and reloading the page forgets it. A malicious browser extension could still read it, so use a key with a low spending limit.',
                )}
              </li>
              <li>{t('Leave confidential information out of your answers.')}</li>
              <li>
                <a href={ANTHROPIC.privacyUrl}>
                  {t('How {provider} handles data', { provider: ANTHROPIC.name })}
                </a>
              </li>
            </ul>
          </details>
          <label htmlFor="api-key">{t('{provider} API key', { provider: ANTHROPIC.name })}</label>
          <input
            id="api-key"
            name="api-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            required
          />
          <p className="small">
            <a href={ANTHROPIC.keysUrl}>{t('Create a key')}</a>
          </p>
          <button type="submit" className="primary">
            {t('Get a review')}
          </button>
        </form>
      )}
      {!review && !traffic && (
        <button
          type="button"
          className="link"
          aria-expanded={example}
          onClick={() => setExample(!example)}
        >
          {example ? t('Hide the example review') : t('See an example review')}
        </button>
      )}
      {!review && !traffic && example && <ExampleReview />}
    </section>
  );
}

function ExampleReview() {
  const { sampleReview, flawed, solutions } = useWorkspace((w) => w.pack);
  const about = [...flawed, ...solutions].find((d) => d.id === sampleReview.design);
  return (
    <div className="example">
      <p className="notice">
        <strong>{t('Example.')}</strong> {sampleReview.note}{' '}
        {t('The design: “{title}”.', { title: about?.title ?? '' })}
      </p>
      <Report review={sampleReview.review} />
    </div>
  );
}

const STATUS_TEXT = {
  addressed: t('Covered'),
  partially_addressed: t('Partly covered'),
  not_addressed: t('Not covered'),
  unclear: t('Unclear'),
} as const;
const SEVERITY_TEXT = {
  critical: t('critical'),
  high: t('high'),
  medium: t('medium'),
  low: t('low'),
} as const;

/** `evidence` is left out for the example, which is about a different design. */
function Report({
  review,
  evidence,
}: {
  review: ReviewResponse | ReviewReport;
  evidence?: EvidenceItem[];
}) {
  const pack = useWorkspace((w) => w.pack);
  const design = useWorkspace((w) => w.document.design);
  const highlight = useWorkspace((w) => w.highlight);
  const free = useWorkspace((w) => !!w.traffic);
  const nameFor = (id: string) => {
    const node = design.nodes.find((n) => n.id === id);
    return node ? nameOf(node) : id;
  };
  return (
    <div className="report">
      {review.summary && <p className="lead">{review.summary}</p>}
      {review.strengths.length > 0 && <h4>{t('What works')}</h4>}
      {review.strengths.map((s) => (
        <article key={s.title}>
          <h5>{s.title}</h5>
          <p>{s.explanation}</p>
          <Evidence refs={s.evidenceRefs} evidence={evidence} />
        </article>
      ))}
      {review.findings.length > 0 && <h4>{t('What to look at')}</h4>}
      {review.findings.map((f) => (
        <article key={f.title} className={`finding ${f.severity}`}>
          <h5>
            {f.title} <span className="tag">{SEVERITY_TEXT[f.severity]}</span>
          </h5>
          <p>{f.explanation}</p>
          {f.suggestedImprovement && (
            <p>
              <strong>{t('Try this:')}</strong> {f.suggestedImprovement}
            </p>
          )}
          {f.tradeoff && (
            <p>
              <strong>{t('The trade-off:')}</strong> {f.tradeoff}
            </p>
          )}
          <Evidence refs={f.evidenceRefs} evidence={evidence} />
          {evidence && f.affectedComponentIds.length > 0 && (
            <button
              type="button"
              className="link"
              onClick={() => highlight(f.affectedComponentIds)}
            >
              {t('Show on the diagram: {names}', {
                names: f.affectedComponentIds.map(nameFor).join(', '),
              })}
            </button>
          )}
        </article>
      ))}
      {review.rubricAssessments.length > 0 && <h4>{t('Your reasoning')}</h4>}
      <dl>
        {review.rubricAssessments.map((a) => (
          <div key={a.rubricItemId}>
            <dt>
              {pack.rubric.items.find((i) => i.id === a.rubricItemId)?.title}{' '}
              <span className="tag">{STATUS_TEXT[a.status]}</span>
            </dt>
            <dd>{a.explanation}</dd>
          </div>
        ))}
      </dl>
      {review.nextExperiment && (
        <p>
          <strong>{t('Next experiment:')}</strong> {review.nextExperiment}
        </p>
      )}
      {review.nextQuestion && (
        <p>
          <strong>{t('Think about this:')}</strong> {review.nextQuestion}
        </p>
      )}
      {'model' in review && (
        <p className="small">
          {free
            ? t('Written by {model}. AI can be wrong.', { model: review.model })
            : t(
                'Written by {model}. AI can be wrong, and it does not decide whether your design passes.',
                { model: review.model },
              )}
          {review.removedCount > 0 &&
            ` ${plural(
              review.removedCount,
              '{n} statement was left out because the evidence did not support it.',
              '{n} statements were left out because the evidence did not support them.',
            )}`}
        </p>
      )}
    </div>
  );
}

function Evidence({ refs, evidence }: { refs: string[]; evidence?: EvidenceItem[] }) {
  const items = refs.flatMap((id) => evidence?.find((e) => e.id === id) ?? []);
  if (items.length === 0) return null;
  return (
    <details className="evidence">
      <summary>{t('Evidence')}</summary>
      <ul className="small">
        {items.map((e) => (
          <li key={e.id}>
            {e.kind === 'learner_answer' ? t('You wrote: “{text}”', { text: e.text }) : e.text}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Solutions() {
  const solutions = useWorkspace((w) => w.pack.solutions);
  const unlocked = useWorkspace((w) => w.solutionsUnlocked);
  return (
    <section>
      <h3>{t('Example solutions')}</h3>
      {unlocked ? (
        <>
          <p>
            {t(
              'These are two designs that meet the targets. Yours can be different and still be right.',
            )}
          </p>
          {solutions.map((s) => (
            <SolutionCard key={s.id} solution={s} />
          ))}
        </>
      ) : (
        <p>{t('They open after you test a design and answer the questions.')}</p>
      )}
    </section>
  );
}

function SolutionCard({ solution }: { solution: Solution }) {
  const pack = useWorkspace((w) => w.pack);
  const design = useWorkspace((w) => w.document.design);
  const result = useWorkspace((w) => w.result)!;
  const replace = useWorkspace((w) => w.replaceDesign);
  const setStep = useWorkspace((w) => w.setStep);
  const [comparison, setComparison] = useState<Awaited<ReturnType<typeof evaluateDesign>> | null>(
    null,
  );
  const [state, setState] = useState<'idle' | 'running' | 'failed'>('idle');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const compare = async () => {
    controller.current = new AbortController();
    setState('running');
    try {
      setComparison(await evaluateDesign(pack, solution.design, controller.current.signal));
      setState('idle');
    } catch {
      if (!controller.current.signal.aborted) setState('failed');
    }
  };

  return (
    <details className="solution">
      <summary>{solution.title}</summary>
      <p>{solution.summary}</p>
      {solution.explanation.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <h4>{t('Choose it when')}</h4>
      <ul>
        {solution.preferWhen.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <h4>{t('What it costs you')}</h4>
      <ul>
        {solution.tradeoffs.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <h4>{t('Not tested here')}</h4>
      <ul>
        {solution.notModelled.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {comparison && (
        <table>
          <caption>{t('The same tests and random seeds on both designs')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('Target')}</th>
              <th scope="col">{t('Yours')}</th>
              <th scope="col">{t('This one')}</th>
            </tr>
          </thead>
          <tbody>
            {comparison.requirements.map((theirs) => {
              const yours = result.outcome.requirements.find(
                (r) =>
                  r.requirementId === theirs.requirementId && r.scenarioId === theirs.scenarioId,
              );
              const show = (r: typeof yours) => {
                if (r?.actual === undefined) {
                  return r?.status === 'not_applicable' ? t('Not needed') : t('Nothing measured');
                }
                const value = showMetric({ key: r.target.metric, value: r.actual });
                return r.status === 'fail' ? t('{value} (missed)', { value }) : value;
              };
              const scenario = pack.scenarios.find((s) => s.id === theirs.scenarioId);
              return (
                <tr key={`${theirs.requirementId}-${theirs.scenarioId}`}>
                  <th scope="row">
                    {requirementLabel(pack, theirs)}{' '}
                    <span className="small">{scenario?.title}</span>
                  </th>
                  <td>{show(yours)}</td>
                  <td>{show(theirs)}</td>
                </tr>
              );
            })}
            <tr>
              <th scope="row">{t('Complexity points')}</th>
              <td>{designCost(pack.challenge, design)}</td>
              <td>{designCost(pack.challenge, solution.design)}</td>
            </tr>
          </tbody>
        </table>
      )}
      {state === 'failed' && (
        <p className="error">{t('The comparison did not finish. Try again.')}</p>
      )}
      <div className="button-row">
        {!comparison && (
          <button type="button" onClick={() => void compare()} disabled={state === 'running'}>
            {state === 'running' ? t('Running the same tests…') : t('Compare with yours')}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            replace(solution.design);
            setStep('design');
          }}
        >
          {t('Open on the canvas')}
        </button>
      </div>
    </details>
  );
}
