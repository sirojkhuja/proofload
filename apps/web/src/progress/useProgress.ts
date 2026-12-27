import { useEffect, useState } from 'react';
import type { Progress } from '@proofload/persistence';

/** Loads after the page is shown. Stays empty when the browser blocks storage. */
export function useProgress(): Progress | null {
  const [progress, setProgress] = useState<Progress | null>(null);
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
  }, []);
  return progress;
}
