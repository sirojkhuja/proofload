import { useEffect, useState } from 'react';
import type { Progress } from '@proofload/persistence';
import { useReceivedWork } from '../app/work.ts';

/** Loads after the page is shown. Stays empty when the browser blocks storage. */
export function useProgress(): Progress | null {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [version, setVersion] = useState(0);
  useReceivedWork(() => setVersion((v) => v + 1));
  useEffect(() => {
    let gone = false;
    import('../app/store.ts')
      .then(({ store }) => store.progress())
      .then(
        (found) => !gone && setProgress(found),
        () => {},
      );
    return () => {
      gone = true;
    };
  }, [version]);
  return progress;
}
