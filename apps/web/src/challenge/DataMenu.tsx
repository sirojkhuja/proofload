import { useRef, useState } from 'react';
import { useAccount } from '../account/account.ts';
import { t } from '../app/language.ts';
import { navigate } from '../app/router.ts';
import { store } from '../app/store.ts';
import { toHash } from '../playground/share.ts';
import { download } from '../ui/download.ts';
import { useWorkspace, useWorkspaceApi } from './workspace.ts';

export function DataMenu() {
  const api = useWorkspaceApi();
  const id = useWorkspace((w) => w.pack.challenge.id);
  const user = useAccount((a) => a.user);
  const file = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'reset' | 'delete' | null>(null);
  /** Takes the design and its normal traffic along, so the learner can change everything. */
  const openInPlayground = async () => {
    const { document, pack } = api.getState();
    const { run } = pack.scenarios[0];
    const top = Math.max(...Object.values(run.mix ?? { all: 1 }));
    const design = structuredClone(document.design);
    for (const node of design.nodes) {
      const share = run.mix?.[node.id];
      if (share !== undefined) node.params = { ...node.params, weight: (share / top) * 100 };
    }
    const traffic = {
      rps: Math.round(run.rps),
      readPercent: Math.round(run.readRatio * 100),
      durationS: Math.max(10, Math.round(run.durationS)),
      clientTimeoutMs: Math.max(10, Math.round(run.clientTimeoutMs)),
      spike: 1,
      failure: null,
    };
    navigate(`playground/${await toHash({ title: t(document.title), design, traffic })}`);
  };
  const close = () => {
    setConfirm(null);
    if (menu.current) menu.current.open = false;
  };
  return (
    <details className="menu" ref={menu}>
      <summary>{t('Your data')}</summary>
      <div className="menu-body">
        <p className="small">
          {user
            ? t('Your work is saved in this browser and in your account.')
            : t('Your work is saved only in this browser.')}
        </p>
        <button
          type="button"
          onClick={() => download(`${id}-design.json`, api.getState().document)}
        >
          {t('Export design')}
        </button>
        <button type="button" onClick={() => void openInPlayground()}>
          {t('Open a copy in the playground')}
        </button>
        <button type="button" onClick={() => file.current?.click()}>
          {t('Import design')}
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const chosen = e.target.files?.[0];
            e.target.value = '';
            if (!chosen) return;
            // Check the size before reading, so a huge file never reaches memory.
            const problem =
              chosen.size > 200_000
                ? t('This file is too large to be a design.')
                : api.getState().importDocument(await chosen.text());
            setMessage(problem ?? t('Design imported. Use Undo to go back.'));
          }}
        />
        <button
          type="button"
          onClick={() =>
            store.exportAll().then(
              (data) => download('proofload-data.json', data),
              () => setMessage(t('This browser has no saved data to export.')),
            )
          }
        >
          {t('Export everything')}
        </button>
        <button type="button" onClick={() => navigate('progress/')}>
          {t('My progress')}
        </button>
        {confirm ? (
          <div className="confirm">
            <p>
              {confirm === 'reset'
                ? t('Start again? This clears your design, answers and review. Past attempts stay.')
                : user
                  ? t(
                      'Delete all saved work from this browser and your account? This cannot be undone.',
                    )
                  : t('Delete all saved work from this browser? This cannot be undone.')}
            </p>
            <button
              type="button"
              className="danger"
              onClick={async () => {
                if (confirm === 'delete') {
                  try {
                    await (user ? store.deleteAll() : store.forget());
                  } catch {
                    setMessage(
                      t('The saved data could not be deleted. Clear it in your browser settings.'),
                    );
                    setConfirm(null);
                    return;
                  }
                  api.setState({ attempts: [] });
                }
                api.getState().reset();
                close();
              }}
            >
              {confirm === 'reset' ? t('Start again') : t('Delete everything')}
            </button>
            <button type="button" onClick={() => setConfirm(null)}>
              {t('Keep my work')}
            </button>
          </div>
        ) : (
          <>
            <button type="button" onClick={() => setConfirm('reset')}>
              {t('Start this challenge again')}
            </button>
            <button type="button" onClick={() => setConfirm('delete')}>
              {t('Delete all saved work')}
            </button>
          </>
        )}
        <p role="status">{message}</p>
      </div>
    </details>
  );
}
