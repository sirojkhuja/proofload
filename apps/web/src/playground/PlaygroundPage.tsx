import { useEffect, useRef, useState } from 'react';
import type { Attempt, Draft } from '@proofload/persistence';
import { t } from '../app/language.ts';
import { store } from '../app/store.ts';
import { useReceivedWork } from '../app/work.ts';
import { Canvas } from '../canvas/Canvas.tsx';
import { Build } from '../challenge/Build.tsx';
import { Explain } from '../challenge/Explain.tsx';
import { Review } from '../challenge/Review.tsx';
import { Playback } from '../challenge/Test.tsx';
import { Steps, Toolbar } from '../challenge/Lab.tsx';
import {
  WorkspaceContext,
  createWorkspace,
  useWorkspace,
  type Step,
  type WorkspaceApi,
} from '../challenge/workspace.ts';
import { newDraft, playground, playgroundPack } from './content.ts';
import { Designs } from './Designs.tsx';
import { fromHash } from './share.ts';
import { TrafficTest } from './TrafficTest.tsx';

const STEPS: { id: Step; label: string }[] = [
  { id: 'brief', label: t('Designs') },
  { id: 'design', label: t('Build@@step') },
  { id: 'test', label: t('Test@@step') },
  { id: 'explain', label: t('Explain@@step') },
  { id: 'review', label: t('Review@@step') },
];

/** Remembers which design was open, so a reload shows it again. Works without storage too. */
const lastOpened = {
  KEY: 'proofload-playground-open',
  get: () => {
    try {
      return localStorage.getItem(lastOpened.KEY);
    } catch {
      return null;
    }
  },
  set: (key: string) => {
    try {
      localStorage.setItem(lastOpened.KEY, key);
    } catch {
      // The most recently changed design opens instead.
    }
  },
};

const listAttempts = (draft: Draft) =>
  store.listAttempts(draft.challengeId).catch((): Attempt[] => []);

export default function PlaygroundPage() {
  const [api, setApi] = useState<WorkspaceApi | null>(null);
  const [badLink, setBadLink] = useState(false);
  const current = useRef<WorkspaceApi | null>(null);

  const open = (
    draft: Draft,
    attempts: Attempt[],
    step: Step,
    saveState: 'ready' | 'unavailable' = 'ready',
  ) => {
    current.current?.getState().cancel();
    current.current?.flush();
    const pack = playgroundPack(draft.document.design, draft.traffic!);
    const next = createWorkspace(pack, draft, attempts, saveState);
    next.getState().setStep(step);
    current.current = next;
    lastOpened.set(next.key);
    setApi(next);
  };
  /** Saves first, so a new design is in the list even before the first change. */
  const start = async (draft: Draft, step: Step) => {
    const saved = await store.saveDraft(draft).then(
      () => 'ready' as const,
      () => 'unavailable' as const,
    );
    open(draft, await listAttempts(draft), step, saved);
  };

  // Another device changed this design. Work in progress here is newer, so it stays.
  useReceivedWork(async (ids) => {
    const now = current.current;
    if (!now || now.busy()) return;
    if (ids.includes(`draft:${now.key}`)) {
      const draft = await store.loadDraft(now.key);
      if (!draft?.traffic) return;
      const attempts = await listAttempts(draft);
      if (current.current === now && !now.busy()) open(draft, attempts, now.getState().step);
    } else if (ids.some((id) => id.startsWith('attempt:'))) {
      now.setState({ attempts: await store.listAttempts(now.key) });
    }
  });
  useEffect(() => {
    let gone = false;
    const openLink = async (): Promise<boolean> => {
      const { hash } = window.location;
      if (!hash.startsWith('#design=')) return false;
      const shared = await fromHash(hash);
      if (gone) return true;
      // Without this, a reload would add the same design again.
      window.history.replaceState(null, '', window.location.pathname);
      setBadLink(!shared);
      if (!shared) return false;
      await start(newDraft(shared.design, shared.traffic, shared.title), 'design');
      return true;
    };
    const openFirst = async () => {
      if ((await openLink()) || gone) return;
      const drafts = await store.listPlaygroundDrafts().catch((): Draft[] => []);
      const latest = drafts.find((d) => d.challengeId === lastOpened.get()) ?? drafts[0];
      if (gone) return;
      if (latest?.traffic) {
        const attempts = await listAttempts(latest);
        if (!gone) open(latest, attempts, 'design');
        return;
      }
      const [simple] = playground.examples;
      await start(newDraft(simple.design, simple.traffic, t('My first idea')), 'brief');
    };
    const onHash = () => void openLink();
    void openFirst();
    window.addEventListener('hashchange', onHash);
    return () => {
      gone = true;
      window.removeEventListener('hashchange', onHash);
      current.current?.getState().cancel();
      current.current?.flush();
    };
    // oxlint-disable-next-line react/exhaustive-deps -- runs once; `open` and `start` use refs only
  }, []);

  if (!api) {
    return (
      <main id="main" className="page message" aria-busy="true">
        <p>{t('Opening the playground…')}</p>
      </main>
    );
  }
  return (
    <WorkspaceContext value={api}>
      <PlaygroundLab
        key={api.key}
        badLink={badLink}
        open={(draft) => void start(draft, 'design')}
      />
    </WorkspaceContext>
  );
}

function PlaygroundLab({ badLink, open }: { badLink: boolean; open: (draft: Draft) => void }) {
  const step = useWorkspace((w) => w.step);
  const title = useWorkspace((w) => w.document.title);
  const selected = useWorkspace((w) => w.selection?.id);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [step, selected]);
  return (
    <main id="main" className="lab">
      <div className="lab-bar">
        <h1>{t('Playground')}</h1>
        <Steps steps={STEPS} />
        <p className="design-title">{title}</p>
      </div>
      <section className="panel" ref={panel} aria-label={STEPS.find((s) => s.id === step)?.label}>
        {badLink && (
          <p className="notice" role="alert">
            {t('The link did not contain a design that can be opened. It may have been cut off.')}
          </p>
        )}
        {step === 'test' ? (
          <TrafficTest />
        ) : step === 'design' ? (
          <Build />
        ) : step === 'explain' ? (
          <Explain />
        ) : step === 'review' ? (
          <Review />
        ) : (
          <Designs open={open} />
        )}
      </section>
      <section className="stage" aria-label={t('Your design')}>
        <Toolbar />
        <Canvas />
        <Playback />
      </section>
    </main>
  );
}
