import { Fragment, useState } from 'react';
import { toShown, toStored, type AllowedComponent } from '@proofload/challenge-schema';
import { componentName, connectionId, type ParamValue } from '@proofload/domain';
import { addCost } from '@proofload/evaluator';
import { KindIcon, StatusIcon } from '../ui/icons.tsx';
import { canRemove, useWorkspace } from './workspace.ts';

const points = (n: number) => `${n} point${n === 1 ? '' : 's'}`;

export function Build() {
  const free = useWorkspace((w) => !!w.traffic);
  const selection = useWorkspace((w) => w.selection);
  const setStep = useWorkspace((w) => w.setStep);
  return (
    <>
      {selection?.type === 'component' ? (
        <ComponentSettings key={selection.id} id={selection.id} />
      ) : selection?.type === 'connection' ? (
        <ConnectionSettings id={selection.id} />
      ) : (
        <>
          <h2>Build your design</h2>
          <p>
            Select a component to change or connect it. You can also drag from the dot on its right
            side to another component.
          </p>
        </>
      )}
      <Palette />
      <Checks />
      {!free && <Hints />}
      <button type="button" className="primary" onClick={() => setStep('test')}>
        Go to the tests
      </button>
    </>
  );
}

function costText(c: AllowedComponent): string {
  const per = Object.entries(c.cost.per).map(([param, n]) => {
    const label = c.editable.find((e) => e.param === param)?.label.toLowerCase() ?? param;
    return `${points(n)} per ${label.replace(/s$/, '')}`;
  });
  return [c.cost.base > 0 || per.length === 0 ? points(c.cost.base) : '', ...per]
    .filter(Boolean)
    .join(', plus ');
}

function Palette() {
  const { challenge } = useWorkspace((w) => w.pack);
  const nodes = useWorkspace((w) => w.document.design.nodes);
  const add = useWorkspace((w) => w.addComponent);
  const free = useWorkspace((w) => !!w.traffic);
  const groups = Map.groupBy(
    challenge.components.filter((c) => free || c.kind !== 'client'),
    (c) => c.group,
  );
  return (
    <section>
      <h3>Add a component</h3>
      {[...groups].map(([group, components]) => (
        <Fragment key={group ?? ''}>
          {group && <h4>{group}</h4>}
          <ul className="palette">
            {components.map((c) => {
              const full = nodes.filter((n) => n.kind === c.kind).length >= c.maxCount;
              return (
                <li key={c.kind}>
                  <button type="button" onClick={() => add(c.kind)} disabled={full}>
                    <KindIcon kind={c.kind} size={24} />
                    <span>
                      <strong>{c.label}</strong>
                      <span className="small">
                        {free ? c.description : full ? 'Already in your design' : costText(c)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Fragment>
      ))}
    </section>
  );
}

const GIVEN_LABELS: Record<string, (v: ParamValue) => string> = {
  concurrency: (v) => `Handles ${String(v)} at a time per instance`,
  serviceMs: (v) => `Own work takes ${String(v)} ms`,
  hitRatio: (v) => `Answers ${Math.round(Number(v) * 100)}% of reads when warm`,
  connections: (v) => `Handles ${String(v)} queries at a time per copy`,
  readMs: (v) => `A read takes ${String(v)} ms`,
  writeMs: (v) => `A write takes ${String(v)} ms`,
  getMs: (v) => `A read takes ${String(v)} ms`,
  putMs: (v) => `A write takes ${String(v)} ms`,
  coldStartMs: (v) => `A new environment needs ${String(v)} ms to start`,
  queueLimit: (v) => `At most ${String(v)} requests wait at each instance`,
  maxDepth: (v) => `Holds up to ${Number(v).toLocaleString('en-US')} jobs`,
  visibilityTimeoutMs: (v) => `A job can be tried again after ${Number(v) / 1000} seconds`,
  maxInstances: (v) => `Autoscaling runs at most ${String(v)} instances`,
  scaleEveryS: (v) => `Autoscaling checks every ${String(v)} seconds`,
  bootS: (v) => `A new instance needs ${String(v)} seconds to start`,
  failoverS: (v) => `A replica can take over after ${String(v)} seconds`,
  ttlS: (v) => `Keeps each item for ${String(v)} seconds`,
  openMs: (v) => `Stops all calls for ${Number(v) / 1000} seconds when it opens`,
  failureRatio: (v) => `Opens when ${Math.round(Number(v) * 100)}% of recent calls failed`,
  burst: (v) => `Allows short bursts of ${Number(v).toLocaleString('en-US')} requests`,
};

const settingText = (e: { on?: string; timeoutMs?: number; retries?: number; fallback?: string }) =>
  [
    e.on && e.on !== 'all' ? `${e.on}s only` : 'reads and writes',
    e.timeoutMs ? `waits up to ${e.timeoutMs.toLocaleString('en-US')} ms` : '',
    e.retries ? `tries ${e.retries + 1} times` : '',
    e.fallback === 'on' ? 'can do without it' : '',
  ]
    .filter(Boolean)
    .join(', ');

function ComponentSettings({ id }: { id: string }) {
  const { challenge } = useWorkspace((w) => w.pack);
  const design = useWorkspace((w) => w.document.design);
  const node = design.nodes.find((n) => n.id === id);
  const rename = useWorkspace((w) => w.rename);
  const remove = useWorkspace((w) => w.removeComponent);
  const connect = useWorkspace((w) => w.connect);
  const select = useWorkspace((w) => w.select);
  const free = useWorkspace((w) => !!w.traffic);
  const removable = useWorkspace((w) => !!node && canRemove(w, node));
  const [name, setName] = useState(node?.label ?? '');
  const [error, setError] = useState<string | null>(null);
  if (!node) return null;
  const allowed = challenge.components.find((c) => c.kind === node.kind);
  const nameOf = (other: string) => {
    const found = design.nodes.find((n) => n.id === other);
    return found ? componentName(found) : other;
  };
  const outgoing = design.edges.filter((e) => e.from === id);
  const targets = design.nodes.filter(
    (n) => n.id !== id && n.kind !== 'client' && !outgoing.some((e) => e.to === n.id),
  );
  /** Some settings only matter while another one has a certain value. */
  const applies = ({ when }: { when?: { param: string; value: string } }) =>
    !when || node.params?.[when.param] === when.value;
  const shownValue = (e: AllowedComponent['editable'][number]) =>
    toShown(e, Number(node.params?.[e.param] ?? toStored(e, e.min)));
  const saveName = () => name.trim() && name !== node.label && rename(id, name.trim());

  return (
    <section className="settings">
      <button type="button" className="back" onClick={() => select(null)}>
        Close settings
      </button>
      <h2>{componentName(node)}</h2>
      {allowed && (
        <p>
          {allowed.description}
          {!free && ` Uses ${points(addCost(node, allowed))}.`}
        </p>
      )}
      <label htmlFor="component-name">Name</label>
      <input
        id="component-name"
        value={name}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
        onBlur={saveName}
        onKeyDown={(e) => e.key === 'Enter' && saveName()}
      />
      {allowed?.editable
        .filter((e) => !e.when && applies(e))
        .map((e) => (
          <NumberField key={e.param} id={id} field={e} value={shownValue(e)} />
        ))}
      {allowed?.choices.filter(applies).map((c) => (
        <ChoiceField key={c.param} id={id} field={c} value={String(node.params?.[c.param] ?? '')} />
      ))}
      {allowed?.editable
        .filter((e) => e.when && applies(e))
        .map((e) => (
          <NumberField key={e.param} id={id} field={e} value={shownValue(e)} />
        ))}
      {allowed && Object.keys(allowed.given).some((k) => GIVEN_LABELS[k]) && (
        <>
          <h3>Fixed in this challenge</h3>
          <ul className="small">
            {Object.entries(allowed.given).flatMap(([k, v]) =>
              GIVEN_LABELS[k] ? [<li key={k}>{GIVEN_LABELS[k](v)}</li>] : [],
            )}
          </ul>
        </>
      )}
      <h3>Sends requests to</h3>
      {outgoing.length === 0 && <p className="small">Nothing yet.</p>}
      <ul className="links">
        {outgoing.map((e) => (
          <li key={connectionId(e)}>
            <button
              type="button"
              onClick={() => select({ type: 'connection', id: connectionId(e) })}
            >
              {nameOf(e.to)}
              <span className="small">{settingText(e)}</span>
            </button>
          </li>
        ))}
      </ul>
      {targets.length > 0 && (
        <>
          <label htmlFor="connect-to">Connect to</label>
          <select
            id="connect-to"
            value=""
            onChange={(e) => {
              const problem = connect(id, e.target.value);
              setError(problem);
              // Stay on this component, so several connections can be added in a row.
              if (!problem) select({ type: 'component', id });
            }}
          >
            <option value="" disabled>
              Choose a component
            </option>
            {targets.map((n) => (
              <option key={n.id} value={n.id}>
                {componentName(n)}
              </option>
            ))}
          </select>
        </>
      )}
      <p role="alert" className="error">
        {error}
      </p>
      {removable && (
        <button type="button" className="danger" onClick={() => remove(id)}>
          Remove {componentName(node)}
        </button>
      )}
    </section>
  );
}

function NumberField({
  id,
  field,
  value,
}: {
  id: string;
  field: AllowedComponent['editable'][number];
  value: number;
}) {
  const setParam = useWorkspace((w) => w.setParam);
  const inputId = `setting-${field.param}`;
  const set = (n: number) => {
    if (Number.isFinite(n))
      setParam(
        id,
        field.param,
        toStored(field, Math.min(field.max, Math.max(field.min, Math.round(n)))),
      );
  };
  // One tenth of the size of the number, so 2,500 moves by 100 and 20 moves by 1.
  const step = value < 100 ? 1 : 10 ** (Math.floor(Math.log10(value)) - 1);
  return (
    <div className="field">
      <label htmlFor={inputId}>{field.label}</label>
      <div className="stepper">
        <button
          type="button"
          onClick={() => set(value - step)}
          disabled={value <= field.min}
          aria-label={`Fewer: ${field.label}`}
        >
          −
        </button>
        <input
          // Remount on change from outside, such as undo, while still allowing free typing.
          key={value}
          id={inputId}
          type="number"
          min={field.min}
          max={field.max}
          defaultValue={value}
          aria-describedby={`${inputId}-help`}
          onBlur={(e) => Number(e.target.value) !== value && set(e.target.valueAsNumber)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <button
          type="button"
          onClick={() => set(value + step)}
          disabled={value >= field.max}
          aria-label={`More: ${field.label}`}
        >
          +
        </button>
      </div>
      <p id={`${inputId}-help`} className="small">
        {field.help} From {field.min.toLocaleString('en-US')} to {field.max.toLocaleString('en-US')}
        .
      </p>
    </div>
  );
}

function ChoiceField({
  id,
  field,
  value,
}: {
  id: string;
  field: AllowedComponent['choices'][number];
  value: string;
}) {
  const setParam = useWorkspace((w) => w.setParam);
  const inputId = `setting-${field.param}`;
  return (
    <div className="field">
      <label htmlFor={inputId}>{field.label}</label>
      <select
        id={inputId}
        value={value}
        aria-describedby={`${inputId}-help`}
        onChange={(e) => setParam(id, field.param, e.target.value)}
      >
        {field.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <p id={`${inputId}-help`} className="small">
        {field.help}
      </p>
    </div>
  );
}

function ConnectionSettings({ id }: { id: string }) {
  const design = useWorkspace((w) => w.document.design);
  const edge = design.edges.find((e) => connectionId(e) === id);
  const setCarries = useWorkspace((w) => w.setCarries);
  const setConnection = useWorkspace((w) => w.setConnection);
  const settings = useWorkspace((w) => w.pack.challenge.connectionSettings);
  const disconnect = useWorkspace((w) => w.disconnect);
  const select = useWorkspace((w) => w.select);
  if (!edge) return null;
  const nameOf = (other: string) => {
    const found = design.nodes.find((n) => n.id === other);
    return found ? componentName(found) : other;
  };
  return (
    <section className="settings">
      <button type="button" className="back" onClick={() => select(null)}>
        Close settings
      </button>
      <h2>
        {nameOf(edge.from)} to {nameOf(edge.to)}
      </h2>
      <fieldset className="choices">
        <legend>This connection carries</legend>
        {(['all', 'read', 'write'] as const).map((on) => (
          <label key={on} className="check">
            <input
              type="radio"
              name="carries"
              checked={(edge.on ?? 'all') === on}
              onChange={() => setCarries(id, on)}
            />
            {on === 'all' ? 'Reads and writes' : on === 'read' ? 'Reads only' : 'Writes only'}
          </label>
        ))}
      </fieldset>
      {settings.includes('timeoutMs') && (
        <ConnectionNumber
          id="connection-timeout"
          label="Stop waiting after (ms)"
          help="0 means it waits as long as the call takes."
          max={60_000}
          value={edge.timeoutMs ?? 0}
          onChange={(timeoutMs) => setConnection(id, { timeoutMs })}
        />
      )}
      {settings.includes('retries') && (
        <ConnectionNumber
          id="connection-retries"
          label="Try again"
          help="How many more times to try when a call fails. Every try is extra traffic."
          max={10}
          value={edge.retries ?? 0}
          onChange={(retries) => setConnection(id, { retries })}
        />
      )}
      {settings.includes('fallback') && (
        <div className="field">
          <label htmlFor="connection-fallback">If the call fails for good</label>
          <select
            id="connection-fallback"
            value={edge.fallback ?? 'off'}
            onChange={(e) => setConnection(id, { fallback: e.target.value as 'off' | 'on' })}
          >
            <option value="off">The whole request fails</option>
            <option value="on">Continue without this part</option>
          </select>
          <p className="small">
            Continuing gives users a simpler answer. Use it only for parts they can do without.
          </p>
        </div>
      )}
      <button type="button" className="danger" onClick={() => disconnect(id)}>
        Remove connection
      </button>
    </section>
  );
}

function ConnectionNumber(props: {
  id: string;
  label: string;
  help: string;
  max: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const { id, label, help, max, value, onChange } = props;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        key={value}
        id={id}
        type="number"
        min={0}
        max={max}
        defaultValue={value}
        aria-describedby={`${id}-help`}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={(e) => {
          const n = Math.min(max, Math.max(0, Math.round(e.target.valueAsNumber) || 0));
          e.target.value = String(n);
          if (n !== value) onChange(n);
        }}
      />
      <p id={`${id}-help`} className="small">
        {help}
      </p>
    </div>
  );
}

function Checks() {
  const rules = useWorkspace((w) => w.rules);
  const highlight = useWorkspace((w) => w.highlight);
  const problems = rules.filter((r) => r.status !== 'pass');
  return (
    <section aria-live="polite">
      <h3>Diagram check</h3>
      {problems.length === 0 ? (
        <p className="row">
          <StatusIcon status="pass" /> No problems found. Test it to see how it performs.
        </p>
      ) : (
        <ul className="checks">
          {problems.map((r) => (
            <li key={r.ruleId} className="row">
              <StatusIcon status={r.status === 'fail' ? 'fail' : 'warn'} />
              <span>
                {r.message}{' '}
                {r.componentIds.length > 0 && (
                  <button type="button" className="link" onClick={() => highlight(r.componentIds)}>
                    Show
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Hints() {
  const hints = useWorkspace((w) => w.pack.hints);
  const shown = useWorkspace((w) => w.hintsShown);
  const showHint = useWorkspace((w) => w.showHint);
  return (
    <section>
      <h3>Hints</h3>
      <ol className="hints" aria-live="polite">
        {hints.slice(0, shown).map((h) => (
          <li key={h.title}>
            <strong>{h.title}</strong>
            <p>{h.text}</p>
          </li>
        ))}
      </ol>
      {shown < hints.length && (
        <button type="button" onClick={showHint}>
          {shown === 0 ? 'Show a hint' : 'Show the next hint'} ({hints.length - shown} left)
        </button>
      )}
    </section>
  );
}
