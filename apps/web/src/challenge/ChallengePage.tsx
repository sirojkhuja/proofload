import { use, useEffect, useMemo, useRef, useState } from 'react';
import { localize, type ChallengePackage } from '@proofload/challenge-schema';
import { challenges } from '../app/content.ts';
import { loadTexts, t } from '../app/language.ts';
import { store } from '../app/store.ts';
import { useReceivedWork } from '../app/work.ts';
import { Canvas } from '../canvas/Canvas.tsx';
import { Brief } from './Brief.tsx';
import { Build } from './Build.tsx';
import { DataMenu } from './DataMenu.tsx';
import { Explain } from './Explain.tsx';
import { Steps, Toolbar } from './Lab.tsx';
import { Review } from './Review.tsx';
import { reviewSession } from './review-session.ts';
import { Playback, Test } from './Test.tsx';
import {
  WorkspaceContext,
  openWorkspace,
  useWorkspace,
  type Step,
  type WorkspaceApi,
} from './workspace.ts';

const STEPS: { id: Step; label: string }[] = [
  { id: 'brief', label: t('Brief') },
  { id: 'design', label: t('Build@@step') },
  { id: 'test', label: t('Test@@step') },
  { id: 'explain', label: t('Explain@@step') },
  { id: 'review', label: t('Review@@step') },
];
const PANELS = { brief: Brief, design: Build, test: Test, explain: Explain, review: Review };

export default function ChallengePage({ id }: { id: string }) {
  use(loadTexts(`challenges/${id}`));
  const pack = useMemo(() => {
    const english = challenges.find((c) => c.challenge.id === id);
    return english && localize(english, t);
  }, [id]);
  if (pack) return <Loaded pack={pack} />;
  return (
    <main id="main" className="page message">
      <h1>{t('This challenge could not be opened')}</h1>
      <p>{t('Its files have a problem. Please report it on GitHub.')}</p>
    </main>
  );
}

function Loaded({ pack }: { pack: ChallengePackage }) {
  const [api, setApi] = useState<WorkspaceApi | null>(null);
  const current = useRef<WorkspaceApi | null>(null);
  // Another device changed this challenge. Work in progress here is newer, so it stays.
  useReceivedWork(async (ids) => {
    const open = current.current;
    if (!open || open.busy()) return;
    if (ids.includes(`draft:${open.key}`)) {
      const next = await openWorkspace(pack);
      if (current.current !== open || open.busy()) return;
      next.getState().setStep(open.getState().step);
      current.current = next;
      setApi(next);
    } else if (ids.some((id) => id.startsWith('attempt:'))) {
      open.setState({ attempts: await store.listAttempts(open.key) });
    }
  });
  useEffect(() => {
    let gone = false;
    void openWorkspace(pack).then((opened) => {
      if (gone) return;
      current.current = opened;
      setApi(opened);
    });
    return () => {
      gone = true;
      reviewSession.clear();
      current.current?.getState().cancel();
      current.current?.flush();
      current.current = null;
    };
  }, [pack]);

  if (!api) {
    return (
      <main id="main" className="page message" aria-busy="true">
        <p>{t('Opening your workspace…')}</p>
      </main>
    );
  }
  return (
    <WorkspaceContext value={api}>
      <Lab />
    </WorkspaceContext>
  );
}

function Lab() {
  const step = useWorkspace((w) => w.step);
  const { challenge } = useWorkspace((w) => w.pack);
  const selected = useWorkspace((w) => w.selection?.id);
  const panel = useRef<HTMLElement>(null);
  const Panel = PANELS[step];

  // Start each step, and the settings of each component, at the top.
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [step, selected]);

  return (
    <main id="main" className="lab">
      <div className="lab-bar">
        <h1>{challenge.title}</h1>
        <Steps steps={STEPS} />
        <DataMenu />
      </div>
      <section className="panel" ref={panel} aria-label={STEPS.find((s) => s.id === step)?.label}>
        <Panel />
      </section>
      <section className="stage" aria-label={t('Your design')}>
        <Toolbar />
        <Canvas />
        <Playback />
      </section>
    </main>
  );
}
