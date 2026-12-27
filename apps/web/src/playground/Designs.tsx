import { useEffect, useRef, useState } from 'react';
import type { Draft } from '@proofload/persistence';
import { store, useWorkspace, useWorkspaceApi } from '../challenge/workspace.ts';
import { download } from '../ui/download.ts';
import { href } from '../app/router.ts';
import { newDraft, playground } from './content.ts';
import { toHash } from './share.ts';

const TOO_LARGE = 200_000;

/** The learner's own designs, examples to start from, and ways to take a design elsewhere. */
export function Designs({ open }: { open: (draft: Draft) => void }) {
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
      setMessage('Link copied. It contains the whole design, so no account is needed to open it.');
    } catch {
      setMessage('Copy the link below. It contains the whole design.');
    }
  };

  return (
    <>
      <h2>Your design</h2>
      <div className="field">
        <label htmlFor="design-title">Name</label>
        <input
          id="design-title"
          defaultValue={document.title}
          maxLength={120}
          onChange={(e) => e.target.value.trim() && retitle(e.target.value.trim())}
        />
      </div>
      <div className="button-row">
        <button type="button" className="primary" onClick={() => setStep('design')}>
          Build
        </button>
        <button type="button" onClick={() => void share()}>
          Copy a link to share
        </button>
        <button type="button" onClick={() => download('proofload-design.json', document)}>
          Export
        </button>
        <button type="button" onClick={() => file.current?.click()}>
          Import
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Design file"
          onChange={async (e) => {
            const chosen = e.target.files?.[0];
            e.target.value = '';
            if (!chosen) return;
            const problem =
              chosen.size > TOO_LARGE
                ? 'This file is too large to be a design.'
                : api.getState().importDocument(await chosen.text());
            setMessage(problem ?? 'Design imported. Use Undo to go back.');
          }}
        />
        {drafts.length > 0 && !confirm && (
          <button type="button" className="danger" onClick={() => setConfirm(true)}>
            Delete
          </button>
        )}
      </div>
      {confirm && (
        <div className="confirm">
          <p>Delete “{document.title}”? This cannot be undone.</p>
          <div className="button-row">
            <button
              type="button"
              className="danger"
              onClick={async () => {
                api.flush();
                try {
                  await store.deleteDraft(api.key);
                  open(drafts[0]);
                } catch {
                  setMessage('The design could not be deleted.');
                }
              }}
            >
              Delete this design
            </button>
            <button type="button" onClick={() => setConfirm(false)}>
              Keep it
            </button>
          </div>
        </div>
      )}
      <p role="status">{message}</p>
      {link && (
        <div className="field">
          <label htmlFor="share-link">Link to this design</label>
          <input id="share-link" readOnly value={link} onFocus={(e) => e.target.select()} />
        </div>
      )}

      {drafts.length > 0 && (
        <section>
          <h3>Other designs</h3>
          <ul className="links">
            {drafts.map((d) => (
              <li key={d.challengeId}>
                <button type="button" onClick={() => open(d)}>
                  {d.document.title}
                  <span className="small">
                    {d.document.design.nodes.length} components, changed{' '}
                    {new Date(d.document.updatedAt).toLocaleDateString()}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3>Start something new</h3>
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
          Your designs are saved only in this browser. Starting a new one keeps the others.
        </p>
      </section>
    </>
  );
}
