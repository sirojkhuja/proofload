import { useState } from 'react';
import { number, t } from '../app/language.ts';
import { KindIcon } from '../ui/icons.tsx';
import { rich } from '../ui/rich.tsx';

/** From the first challenge: 20 queries at a time, 3 ms each. */
const DATABASE_READS_PER_SECOND = 20 / 0.003;
const CACHE_HITS = 0.9;
const round = (n: number) => number(n, 0);

/** A quick estimate for the home page. Challenges run the real simulator. */
export function LoadRig() {
  const [reads, setReads] = useState(10_000);
  const [cache, setCache] = useState(false);
  const atDatabase = cache ? reads * (1 - CACHE_HITS) : reads;
  const load = atDatabase / DATABASE_READS_PER_SECOND;
  const lost = Math.max(0, atDatabase - DATABASE_READS_PER_SECOND);
  const failing = lost > 0;
  const dots = Math.max(2, Math.round(reads / 2500));

  const wire = (from: number, to: number, y: number, count: number, failed: boolean) => (
    <g>
      <path className="wire" d={`M${from} ${y}H${to}`} />
      {Array.from({ length: count }, (_, i) => (
        <circle
          key={`${count}-${i}`}
          r="4"
          className={failed && i % 3 === 0 ? 'dot failed' : 'dot'}
        >
          <animateMotion
            dur="1.6s"
            begin={`${(-1.6 * i) / count}s`}
            repeatCount="indefinite"
            path={`M${from} ${y}H${to}`}
          />
        </circle>
      ))}
    </g>
  );

  return (
    <div className="rig">
      <svg viewBox="0 0 560 250" aria-hidden="true">
        {wire(96, 172, 125, dots, false)}
        {cache && wire(252, 304, 125, dots, false)}
        {wire(
          cache ? 384 : 252,
          436,
          125,
          cache ? Math.max(1, Math.round(dots / 5)) : dots,
          failing,
        )}
        <RigBox x={16} label={t('Users')} kind="client" />
        <RigBox x={172} label={t('Service')} kind="service" />
        {cache && <RigBox x={304} label={t('Cache')} kind="cache" />}
        <g className={failing ? 'rig-db failing' : 'rig-db'}>
          <rect x="436" y="50" width="108" height="150" rx="8" className="tank" />
          <rect
            x="436"
            y={200 - 150 * Math.min(1, load)}
            width="108"
            height={150 * Math.min(1, load)}
            rx="8"
            className="tank-fill"
          />
          <text x="490" y="120" textAnchor="middle" className="tank-value">
            {Math.round(load * 100)}%
          </text>
          <text x="490" y="224" textAnchor="middle">
            {t('Database')}
          </text>
        </g>
      </svg>
      <div className="rig-controls">
        <label htmlFor="rig-reads">
          {rich(
            'Traffic: <b>{n}</b> reads per second',
            { b: (n) => <strong>{n}</strong> },
            { n: reads },
          )}
        </label>
        <input
          id="rig-reads"
          type="range"
          min={1000}
          max={20000}
          step={500}
          value={reads}
          onChange={(e) => setReads(Number(e.target.value))}
        />
        <label className="check">
          <input type="checkbox" checked={cache} onChange={(e) => setCache(e.target.checked)} />
          {t('Add a cache that answers 90% of reads')}
        </label>
        <p role="status" className={failing ? 'verdict bad' : 'verdict'}>
          {failing
            ? t('The database can serve about {limit}. {lost} reads per second fail.', {
                limit: round(DATABASE_READS_PER_SECOND),
                lost: round(lost),
              })
            : t('The database keeps up with {n} reads per second.', { n: round(atDatabase) })}
        </p>
      </div>
    </div>
  );
}

const RigBox = ({ x, label, kind }: { x: number; label: string; kind: string }) => (
  <g>
    <rect x={x} y="85" width="80" height="80" rx="8" className="box" />
    <svg x={x + 24} y="109" width="32" height="32">
      <KindIcon kind={kind} size={32} />
    </svg>
    <text x={x + 40} y="188" textAnchor="middle">
      {label}
    </text>
  </g>
);
