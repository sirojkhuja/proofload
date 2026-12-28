import { useRef, useState } from 'react';
import { MAX_BACKUP_BYTES } from '@proofload/persistence';
import { useAccount } from '../account/account.ts';
import { Link } from '../app/App.tsx';
import { plural, t } from '../app/language.ts';
import { store } from '../app/store.ts';
import { download } from '../ui/download.ts';

/** Takes everything to another browser, or deletes it. */
export function Backup({ onChange }: { onChange: () => Promise<void> }) {
  const user = useAccount((a) => a.user);
  const offered = useAccount((a) => a.providers.length > 0);
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  const read = async (chosen: File) => {
    try {
      const result =
        chosen.size > MAX_BACKUP_BYTES ? undefined : await store.importAll(await chosen.text());
      if (!result) {
        setMessage(t('This file does not contain exported Proofload work.'));
        return;
      }
      await onChange();
      setMessage(
        [
          result.added === 0
            ? t('Everything in this file is already here.')
            : plural(result.added, 'Added {n} item.', 'Added {n} items.'),
          result.skipped > 0 &&
            plural(
              result.skipped,
              '{n} item could not be read and was left out.',
              '{n} items could not be read and were left out.',
            ),
        ]
          .filter(Boolean)
          .join(' '),
      );
    } catch {
      setMessage(t('The work could not be saved in this browser.'));
    }
  };

  return (
    <section>
      <h2>{t('Your data')}</h2>
      <p>
        {user
          ? t('Your work is saved in this browser and in your account. You can also export a copy.')
          : t(
              'Your work is saved only in this browser. To keep a copy or move to another device, export everything and import the file there.',
            )}
      </p>
      {offered && !user && (
        <p>
          <Link to="account/">{t('Or sign in, and every device keeps the same work.')}</Link>
        </p>
      )}
      <div className="button-row">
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
        <button type="button" onClick={() => file.current?.click()}>
          {t('Import a file')}
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label={t('File with exported work')}
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = '';
            if (chosen) void read(chosen);
          }}
        />
        {!confirm && (
          <button type="button" className="danger" onClick={() => setConfirm(true)}>
            {t('Delete all saved work')}
          </button>
        )}
      </div>
      {confirm && (
        <div className="confirm">
          <p>
            {user
              ? t(
                  'Delete all saved work from this browser and your account? This cannot be undone.',
                )
              : t('Delete all saved work from this browser? This cannot be undone.')}
          </p>
          <div className="button-row">
            <button
              type="button"
              className="danger"
              onClick={async () => {
                setConfirm(false);
                try {
                  await (user ? store.deleteAll() : store.forget());
                  await onChange();
                  setMessage(t('Everything is deleted.'));
                } catch {
                  setMessage(
                    t('The saved data could not be deleted. Clear it in your browser settings.'),
                  );
                }
              }}
            >
              {t('Delete everything')}
            </button>
            <button type="button" onClick={() => setConfirm(false)}>
              {t('Keep my work')}
            </button>
          </div>
        </div>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
