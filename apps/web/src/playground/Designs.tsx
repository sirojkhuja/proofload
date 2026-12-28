import { useEffect, useRef, useState } from 'react';
import type { Draft } from '@proofload/persistence';
import { useAccount } from '../account/account.ts';
import { useWorkspace, useWorkspaceApi } from '../challenge/workspace.ts';
import { download } from '../ui/download.ts';
import { current, plural, t } from '../app/language.ts';
import { href } from '../app/router.ts';
import { store } from '../app/store.ts';
import { newDraft, playground } from './content.ts';
import { toHash } from './share.ts';

const TOO_LARGE = 200_000;

/** The learner's own designs, examples to start from, and ways to take a design elsewhere. */
export function Designs({ open }: { open: (draft: Draft) => void }) {
  const user = useAccount((a) => a.user);
  const api = useWorkspaceApi();
  const document = useWorkspace((w) => w.document);
  const retitle = useWorkspace((w) => w.retitle);
  const setStep = useWorkspace((w) => w.setStep);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [link, setLink] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let gone = false;
    store.listPlaygroundDrafts().then(
      (found) => !gone && setDrafts(found.filter((d) => d.document.id !== document.id)),
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [document.id]);
  // An old link would show an old design.
  useEffect(() => setLink(null), [document]);

  const share = async () => {
    const { traffic } = api.getState();
    if (!traffic) return;
    const hash = await toHash({ title: document.title, design: document.design, traffic });
    const url = `${window.location.origin}${href('playground/')}${hash}`;
    setLink(url);
    try {
      await navigator.clipboard.writeText(url);
      setMessage(
        t('Link copied. It contains the whole design, so no account is needed to open it.'),
      );
    } catch {
      setMessage(t('Copy the link below. It contains the whole design.'));
    }
  };

  return (
    <>
      <h2>{t('Your design')}</h2>
      <div className="field">
        <label htmlFor="design-title">{t('Name')}</label>
        <input
          id="design-title"
          defaultValue={document.title}
          maxLength={120}
          onChange={(e) => e.target.value.trim() && retitle(e.target.value.trim())}
        />
      </div>
      <div className="button-row">
        <button type="button" className="primary" onClick={() => setStep('design')}>
          {t('Build')}
        </button>
        <button type="button" onClick={() => void share()}>
          {t('Copy a link to share')}
        </button>
        <button type="button" onClick={() => download('proofload-design.json', document)}>
          {t('Export')}
        </button>
        <button type="button" onClick={() => file.current?.click()}>
          {t('Import')}
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label={t('Design file')}
          onChange={async (e) => {
            const chosen = e.target.files?.[0];
            e.target.value = '';
            if (!chosen) return;
            const problem =
              chosen.size > TOO_LARGE
                ? t('This file is too large to be a design.')
                : api.getState().importDocument(await chosen.text());
            setMessage(problem ?? t('Design imported. Use Undo to go back.'));
          }}
        />
        {drafts.length > 0 && !confirm && (
          <button type="button" className="danger" onClick={() => setConfirm(true)}>
            {t('Delete')}
          </button>
        )}
      </div>
      {confirm && (
        <div className="confirm">
          <p>{t('Delete “{title}”? This cannot be undone.', { title: document.title })}</p>
          <div className="button-row">
            <button
              type="button"
              className="danger"
              onClick={async () => {
                api.getState().cancel();
                api.flush();
                try {
                  await store.deleteDraft(api.key);
                  open(drafts[0]);
                } catch {
                  setMessage(t('The design could not be deleted.'));
                }
              }}
            >
              {t('Delete this design')}
            </button>
            <button type="button" onClick={() => setConfirm(false)}>
              {t('Keep it')}
            </button>
          </div>
        </div>
      )}
      <p role="status">{message}</p>
      {link && (
        <div className="field">
          <label htmlFor="share-link">{t('Link to this design')}</label>
          <input id="share-link" readOnly value={link} onFocus={(e) => e.target.select()} />
        </div>
      )}

      {drafts.length > 0 && (
        <section>
          <h3>{t('Other designs')}</h3>
          <ul className="links">
            {drafts.map((d) => (
              <li key={d.challengeId}>
                <button type="button" onClick={() => open(d)}>
                  {d.document.title}
                  <span className="small">
                    {plural(
                      d.document.design.nodes.length,
                      '{n} component, changed {date}',
                      '{n} components, changed {date}',
                      {
                        date: new Date(d.document.updatedAt).toLocaleDateString(
                          current.info.locale,
                        ),
                      },
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3>{t('Start something new')}</h3>
        <ul className="links">
          {playground.examples.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => open(newDraft(e.design, e.traffic))}>
                {e.title}
                <span className="small">{e.summary}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="small">
          {user
            ? t('Your designs are saved in your account. Starting a new one keeps the others.')
            : t(
                'Your designs are saved only in this browser. Starting a new one keeps the others.',
              )}
        </p>
      </section>
    </>
  );
}
