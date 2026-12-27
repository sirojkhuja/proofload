import { useEffect, useRef, useState } from 'react';
import type { ChallengePackage } from '@proofload/challenge-schema';
import { challenges } from '../app/content.ts';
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
  { id: 'brief', label: 'Brief' },
  { id: 'design', label: 'Build' },
  { id: 'test', label: 'Test' },
  { id: 'explain', label: 'Explain' },
  { id: 'review', label: 'Review' },
];
const PANELS = { brief: Brief, design: Build, test: Test, explain: Explain, review: Review };

export default function ChallengePage({ id }: { id: string }) {
  const pack = challenges.find((c) => c.challenge.id === id);
  if (pack) return <Loaded pack={pack} />;
  return (
    <main id="main" className="page message">
      <h1>This challenge could not be opened</h1>
      <p>Its files have a problem. Please report it on GitHub.</p>
    </main>
  );
}

function Loaded({ pack }: { pack: ChallengePackage }) {
  const [api, setApi] = useState<WorkspaceApi | null>(null);
  useEffect(() => {
    let current: WorkspaceApi | null = null;
    let gone = false;
    void openWorkspace(pack).then((opened) => {
      if (gone) return;
      current = opened;
      setApi(opened);
    });
    return () => {
      gone = true;
      reviewSession.clear();
      current?.getState().cancel();
      current?.flush();
    };
  }, [pack]);

  if (!api) {
    return (
      <main id="main" className="page message" aria-busy="true">
        <p>Opening your workspace…</p>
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
      <section className="stage" aria-label="Your design">
        <Toolbar />
        <Canvas />
        <Playback />
      </section>
    </main>
  );
}
