import { useMemo } from 'react';
import type { CSSProperties } from 'react';

/** Simple deterministic pseudo-random generator for decorative stars. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Fixed starfield + soft glows + original skyline silhouette. Purely decorative. */
export function SkyBackdrop() {
  const stars = useMemo(() => {
    const rnd = lcg(20261227);
    return Array.from({ length: 42 }, (_, i) => ({
      id: i,
      left: `${(rnd() * 100).toFixed(2)}%`,
      top: `${(rnd() * 68).toFixed(2)}%`,
      size: `${(1 + rnd() * 2).toFixed(1)}px`,
      duration: `${(3 + rnd() * 5).toFixed(1)}s`,
      delay: `${(-rnd() * 5).toFixed(1)}s`,
      opacity: (0.25 + rnd() * 0.5).toFixed(2),
    }));
  }, []);

  return (
    <div className="sky-backdrop" aria-hidden="true">
      <div className="sky-glow -top-32 -left-24 h-[28rem] w-[28rem] bg-p1/25" />
      <div className="sky-glow -top-24 -right-20 h-[26rem] w-[26rem] bg-p2/20" />
      <div className="sky-glow bottom-[-10rem] left-1/2 h-[26rem] w-[34rem] -translate-x-1/2 bg-guard/20" />

      {stars.map((s) => (
        <span
          key={s.id}
          className="sky-star"
          style={
            {
              left: s.left,
              top: s.top,
              width: s.size,
              height: s.size,
              opacity: Number(s.opacity),
              '--dur': s.duration,
              '--delay': s.delay,
            } as CSSProperties
          }
        />
      ))}

      <svg className="skyline" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true">
        <path
          fill="currentColor"
          d="M0 320V252h44v-36h26v36h38v-72h44v72h26v-42h34v42h46V180h54v72h22v-34h46v34h44V128l16-34 16 34v124h38v-52h42v52h22V196h56v56h20v-88h48v88h34V150h40v102h46v-62h36v62h34V92h44v160h24v-42h38v42h40v-74h52v74h28V142h46v110h30v-56h44v56h38V186h52v66h26v-92h44v92h28v-36h40v36h38v-72h48v72h22v-44h34v44h62v68Z"
        />
      </svg>
    </div>
  );
}
