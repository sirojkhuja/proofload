import { nameOf, t } from '../app/language.ts';
import { Attempts, RunControls, RunDetails, ScenarioResult } from '../challenge/Test.tsx';
import { isStale, useWorkspace } from '../challenge/workspace.ts';
import { FAILURES, FIELDS } from './traffic.ts';

/** Kinds that run on separate instances, so one of them can fail. */
const HAS_INSTANCES = new Set(['service', 'worker', 'custom', 'api_gateway', 'cache']);

export function TrafficTest() {
  const traffic = useWorkspace((w) => w.traffic)!;
  const setTraffic = useWorkspace((w) => w.setTraffic);
  const setStep = useWorkspace((w) => w.setStep);
  const nodes = useWorkspace((w) => w.document.design.nodes);
  const scenarios = useWorkspace((w) => w.pack.scenarios);
  const result = useWorkspace((w) => w.result);
  const stale = useWorkspace(isStale);
  const { failure } = traffic;
  const broken = nodes.find((n) => n.id === failure?.componentId);
  return (
    <>
      <h2>{t('Test your design')}</h2>
      <RunControls />
      {result && stale && (
        <p className="notice">
          {t('These results are for an earlier version of your design or traffic.')}
        </p>
      )}
      {result &&
        scenarios
          .filter((s) => result.runs.some((r) => r.scenarioId === s.id))
          .map((s) => <ScenarioResult key={s.id} id={s.id} />)}
      {result && (
        <button type="button" onClick={() => setStep('explain')}>
          {t('Explain your design')}
        </button>
      )}

      <section>
        <h3>{t('Traffic')}</h3>
        {FIELDS.map((f) => (
          <div key={f.key} className="field">
            <label htmlFor={`traffic-${f.key}`}>{f.label}</label>
            <input
              key={traffic[f.key]}
              id={`traffic-${f.key}`}
              type="number"
              min={f.min}
              max={f.max}
              defaultValue={traffic[f.key]}
              aria-describedby={`traffic-${f.key}-help`}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              onBlur={(e) => {
                const n = Math.round(e.target.valueAsNumber);
                const value = Number.isFinite(n)
                  ? Math.min(f.max, Math.max(f.min, n))
                  : traffic[f.key];
                // Also corrects the text when the number was out of range.
                e.target.value = String(value);
                if (value !== traffic[f.key]) setTraffic({ ...traffic, [f.key]: value });
              }}
            />
            <p id={`traffic-${f.key}-help`} className="small">
              {f.help}
            </p>
          </div>
        ))}
      </section>

      <section>
        <h3>{t('Break something')}</h3>
        <div className="field">
          <label htmlFor="failure-target">{t('Component that fails')}</label>
          <select
            id="failure-target"
            value={broken?.id ?? ''}
            onChange={(e) =>
              setTraffic({
                ...traffic,
                failure: e.target.value ? { componentId: e.target.value, type: 'down' } : null,
              })
            }
          >
            <option value="">{t('Nothing fails')}</option>
            {nodes
              .filter((n) => n.kind !== 'client')
              .map((n) => (
                <option key={n.id} value={n.id}>
                  {nameOf(n)}
                </option>
              ))}
          </select>
        </div>
        {broken && failure && (
          <div className="field">
            <label htmlFor="failure-type">{t('What happens to it')}</label>
            <select
              id="failure-type"
              value={failure.type}
              onChange={(e) =>
                setTraffic({
                  ...traffic,
                  failure: { ...failure, type: e.target.value as typeof failure.type },
                })
              }
            >
              {(['down', 'one-down', 'slow'] as const)
                .filter((type) => type !== 'one-down' || HAS_INSTANCES.has(broken.kind))
                .map((type) => (
                  <option key={type} value={type}>
                    {FAILURES[type]}
                  </option>
                ))}
            </select>
            <p className="small">
              {t('It starts after a third of the test and lasts for a third.')}
            </p>
          </div>
        )}
      </section>
      <Attempts />
      {result && <RunDetails runs={result.runs} />}
    </>
  );
}
