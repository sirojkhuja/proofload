import { useEffect } from 'react';
import { designCost } from '@proofload/evaluator';
import { t } from '../app/language.ts';
import { rich } from '../ui/rich.tsx';
import { isStale, useWorkspace, type Step } from './workspace.ts';

export function Steps({ steps }: { steps: { id: Step; label: string }[] }) {
  const step = useWorkspace((w) => w.step);
  const setStep = useWorkspace((w) => w.setStep);
  return (
    <nav aria-label={t('Steps')}>
      <ol className="steps">
        {steps.map(({ id, label }) => (
          <li key={id}>
            <button
              type="button"
              aria-current={id === step ? 'step' : undefined}
              onClick={() => setStep(id)}
            >
              {label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Toolbar() {
  const pack = useWorkspace((w) => w.pack);
  const design = useWorkspace((w) => w.document.design);
  const undo = useWorkspace((w) => w.undo);
  const redo = useWorkspace((w) => w.redo);
  const canUndo = useWorkspace((w) => w.past.length > 0);
  const canRedo = useWorkspace((w) => w.future.length > 0);
  const stale = useWorkspace(isStale);
  const unsaved = useWorkspace((w) => w.saveState === 'unavailable');
  const free = useWorkspace((w) => !!w.traffic);
  const cost = designCost(pack.challenge, design);
  const budget = pack.challenge.requirements.budgetPoints;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement && event.target.closest('input, textarea, select');
      if (typing || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  return (
    <div className="toolbar">
      <button type="button" onClick={undo} disabled={!canUndo}>
        {t('Undo')}
      </button>
      <button type="button" onClick={redo} disabled={!canRedo}>
        {t('Redo')}
      </button>
      {!free && (
        <p className={cost > budget ? 'cost over' : 'cost'}>
          {rich(
            cost > budget
              ? '<b>{cost} of {budget}</b> points, over budget'
              : '<b>{cost} of {budget}</b> points',
            { b: (text) => <strong>{text}</strong> },
            { cost, budget },
          )}
        </p>
      )}
      <p className="notice" role="status">
        {stale &&
          (free
            ? t('Design or traffic changed since the last test.')
            : t('Design changed since the last test.'))}
        {unsaved && ` ${t('Your browser is not saving this work.')}`}
      </p>
    </div>
  );
}
