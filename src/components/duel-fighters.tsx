import type { ReactNode, SVGProps } from 'react';
import type { Action, BotId } from '../game/types';
import {
  faceForPose,
  fighterAt,
  poseForAction,
  type ArmedTokenView,
  type FighterFace,
  type FighterPose,
  type FighterSide,
  type FighterStance,
} from '../game/duel-presentation';
import { cn } from '../lib/misc';

/* -------------------------------------------------------------------------- */
/*                                Shared glyphs                               */
/* -------------------------------------------------------------------------- */

function GlyphPaths({ action }: { action: Action }) {
  if (action === 'STRIKE') {
    return (
      <path d="M13.6 1.6 4.3 13.5c-.3.4 0 .9.5.9h4.7l-1.4 7.2c-.1.6.7 1 1.1.5l9.4-12.4c.3-.4 0-.9-.5-.9h-4.9l1.4-6.3c.1-.6-.6-.9-1-.4Z" fill="currentColor" />
    );
  }
  if (action === 'CHARGE') {
    return (
      <g fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
        <circle cx="12" cy="12" r="3.1" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="6.6" />
        <path d="M4.2 8.3C5.7 4.9 9.3 3 12 3" />
        <path d="M19.8 15.7C18.3 19.1 14.7 21 12 21" />
        <path d="M19.4 7.2 21 5.6M4.6 16.8 3 18.4" />
      </g>
    );
  }
  return (
    <g>
      <path d="M12 1.9 19.9 4.8v6.4c0 5.1-3.3 8.8-7.9 11.1C7.4 20 4.1 16.3 4.1 11.2V4.8L12 1.9Z" fill="currentColor" />
      <path d="m8.3 11.7 2.6 2.6 4.8-5.1" fill="none" stroke="var(--pd-ink, #10284A)" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

/** Move glyph usable inside HTML or nested inside a prop SVG. */
function Glyph({
  action,
  color,
  className,
  ...rest
}: { action: Action; color?: string; className?: string } & Omit<SVGProps<SVGSVGElement>, 'viewBox'>) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      className={className}
      style={color ? { color } : undefined}
      {...rest}
    >
      <GlyphPaths action={action} />
    </svg>
  );
}

/** Deterministic spiral for dizzy eyes (never a cross / X). */
export function spiralPath(cx: number, cy: number, r0 = 2.4, r1 = 15, turns = 2.25): string {
  const steps = 30;
  const points: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    const radius = r0 + (r1 - r0) * t;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    points.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return points.join(' ');
}

/* -------------------------------------------------------------------------- */
/*                                  TELL token                                */
/* -------------------------------------------------------------------------- */

/** Large glowing move icon carried on the character itself. */
export function TellToken({ token }: { token: ArmedTokenView }) {
  const side = token.player === 0 ? 'p1' : 'p2';
  return (
    <div
      className={cn('pd-tell', `pd-tell--${token.action.toLowerCase()}`)}
      data-phase={token.phase}
      data-action={token.action}
      data-testid={`tell-token-${side}`}
      role="img"
      aria-label={`Tell armed: repeat ${token.action} for double points`}
    >
      <div className="pd-tell__ring">
        <Glyph action={token.action} className="pd-tell__icon" />
        {token.phase === 'shatter' ? (
          <span className="pd-tell__shards" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        ) : null}
      </div>
      <span className="pd-tell__ribbon" aria-hidden="true">
        TELL {token.action} ×2
      </span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 Move props                                 */
/* -------------------------------------------------------------------------- */

/** Jagged crack drawn across a knocked-away prop: paper-colored gap plus an ink fracture line. */
function Crack({ d, transform }: { d: string; transform?: string }) {
  return (
    <g className="pd-prop__crack" fill="none" strokeLinecap="round" strokeLinejoin="round" transform={transform}>
      <path d={d} stroke="#FFF8E8" strokeWidth="16" />
      <path d={d} stroke="#10284A" strokeWidth="6" />
    </g>
  );
}

function StrikePropArt({ knocked = false }: { knocked?: boolean }) {
  return (
    <>
      <rect x="268" y="152" width="112" height="112" rx="26" fill="#10284A" opacity=".22" transform="rotate(14 324 208)" />
      <rect x="262" y="142" width="112" height="112" rx="26" fill="#FFB020" stroke="#10284A" strokeWidth="10" transform="rotate(14 318 198)" />
      <path d="M286 168 L306 196" stroke="#FFF3D0" strokeWidth="7" strokeLinecap="round" opacity=".7" transform="rotate(14 318 198)" />
      <Glyph action="STRIKE" color="#10284A" x={282} y={162} width={72} height={72} />
      {knocked ? (
        <Crack d="M320 138 L304 170 L326 190 L304 214 L324 240 L314 264" transform="rotate(14 318 198)" />
      ) : null}
    </>
  );
}

function ChargePropArt({ knocked = false }: { knocked?: boolean }) {
  return (
    <>
      <circle cx="329" cy="209" r="60" fill="#10284A" opacity=".2" />
      <circle cx="322" cy="202" r="58" fill="#7C5CFF" stroke="#10284A" strokeWidth="10" />
      <circle cx="322" cy="202" r="41" fill="none" stroke="#FFFDF6" strokeWidth="5" strokeDasharray="9 13" strokeLinecap="round" opacity=".6" />
      <ellipse cx="300" cy="176" rx="16" ry="9" fill="#FFFDF6" opacity=".28" transform="rotate(-30 300 176)" />
      <Glyph action="CHARGE" color="#FFFDF6" x={290} y={170} width={64} height={64} />
      <g fill="#FFD9F2">
        <circle cx="372" cy="150" r="6" />
        <circle cx="382" cy="246" r="5" />
        <circle cx="272" cy="150" r="5" />
      </g>
      {knocked ? <Crack d="M318 136 L302 166 L328 190 L304 214 L326 240 L316 270" /> : null}
    </>
  );
}

function GuardPropArt({ knocked = false }: { knocked?: boolean }) {
  return (
    <>
      <circle cx="324" cy="214" r="64" fill="#10284A" opacity=".2" />
      <circle cx="317" cy="207" r="62" fill="#16A66A" stroke="#10284A" strokeWidth="10" />
      <circle cx="317" cy="207" r="46" fill="#FFFDF6" fillOpacity=".14" stroke="#FFFDF6" strokeOpacity=".55" strokeWidth="5" />
      <Glyph action="GUARD" color="#FFFDF6" x={274} y={164} width={86} height={86} />
      {knocked ? <Crack d="M316 136 L300 168 L328 192 L304 216 L324 244 L316 276" /> : null}
    </>
  );
}

function MoveProp({ pose }: { pose: FighterPose }) {
  if (pose === 'strike') {
    return (
      <g className="pd-prop pd-prop--strike" data-prop="STRIKE">
        <StrikePropArt />
      </g>
    );
  }
  if (pose === 'charge') {
    return (
      <g className="pd-prop pd-prop--charge" data-prop="CHARGE">
        <ChargePropArt />
      </g>
    );
  }
  if (pose === 'guard') {
    return (
      <g className="pd-prop pd-prop--guard" data-prop="GUARD">
        <GuardPropArt />
      </g>
    );
  }
  return null;
}

/** The played move after the freeze: cracked and knocked away from the character. */
function KnockedProp({ action }: { action: Action }) {
  const pose = poseForAction(action);
  return (
    <g
      className={cn('pd-prop', 'pd-prop--knocked', `pd-prop--${action.toLowerCase()}`)}
      data-prop={action}
      data-knocked="true"
    >
      {pose === 'strike' ? <StrikePropArt knocked /> : pose === 'charge' ? <ChargePropArt knocked /> : <GuardPropArt knocked />}
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   NIMBUS                                   */
/* -------------------------------------------------------------------------- */

const NIMBUS_BODY =
  'M96 338C52 338 32 298 58 266 40 222 82 186 122 200 136 148 208 140 232 186 266 160 322 180 322 224 362 222 372 282 342 306 332 332 298 342 270 334 246 358 196 356 174 336 148 354 108 350 96 338Z';

function NimbusFace({ face }: { face: FighterFace }) {
  const cheeks = (
    <>
      <ellipse cx="126" cy="288" rx="16" ry="10" fill="#F0563F" opacity={face === 'happy' ? 0.6 : 0.42} />
      <ellipse cx="274" cy="288" rx="16" ry="10" fill="#F0563F" opacity={face === 'happy' ? 0.6 : 0.42} />
    </>
  );

  if (face === 'calm') {
    return (
      <g className="pd-face">
        {cheeks}
        <ellipse cx="164" cy="248" rx="20" ry="25" fill="#FFFDF4" stroke="#10284A" strokeWidth="8" />
        <ellipse cx="236" cy="248" rx="20" ry="25" fill="#FFFDF4" stroke="#10284A" strokeWidth="8" />
        <circle cx="171" cy="251" r="9.5" fill="#10284A" />
        <circle cx="243" cy="251" r="9.5" fill="#10284A" />
        <circle cx="168" cy="247" r="3.2" fill="#fff" />
        <circle cx="240" cy="247" r="3.2" fill="#fff" />
        <path d="M144 221q17-10 36-2M220 219q19-8 36 2" fill="none" stroke="#10284A" strokeWidth="7" strokeLinecap="round" />
        <path d="M184 288q16 13 32 0" fill="none" stroke="#10284A" strokeWidth="8" strokeLinecap="round" />
      </g>
    );
  }
  if (face === 'focused') {
    return (
      <g className="pd-face">
        {cheeks}
        <ellipse cx="164" cy="250" rx="20" ry="21" fill="#FFFDF4" stroke="#10284A" strokeWidth="8" />
        <ellipse cx="236" cy="250" rx="20" ry="21" fill="#FFFDF4" stroke="#10284A" strokeWidth="8" />
        <circle cx="172" cy="252" r="9" fill="#10284A" />
        <circle cx="244" cy="252" r="9" fill="#10284A" />
        <circle cx="169" cy="248" r="3" fill="#fff" />
        <circle cx="241" cy="248" r="3" fill="#fff" />
        <path d="M140 220l42 12M260 220l-42 12" fill="none" stroke="#10284A" strokeWidth="9" strokeLinecap="round" />
        <path d="M186 292q14-7 28 0" fill="none" stroke="#10284A" strokeWidth="8" strokeLinecap="round" />
      </g>
    );
  }
  if (face === 'fierce') {
    return (
      <g className="pd-face">
        {cheeks}
        <ellipse cx="164" cy="250" rx="20" ry="22" fill="#FFFDF4" stroke="#10284A" strokeWidth="8" />
        <ellipse cx="236" cy="250" rx="20" ry="22" fill="#FFFDF4" stroke="#10284A" strokeWidth="8" />
        <circle cx="173" cy="252" r="8.5" fill="#10284A" />
        <circle cx="245" cy="252" r="8.5" fill="#10284A" />
        <circle cx="170" cy="248" r="2.8" fill="#fff" />
        <circle cx="242" cy="248" r="2.8" fill="#fff" />
        <path d="M136 214l48 18M264 214l-48 18" fill="none" stroke="#10284A" strokeWidth="10" strokeLinecap="round" />
        <path d="M180 284q20-10 40 0-4 24-20 26-16-2-20-26Z" fill="#10284A" />
        <ellipse cx="200" cy="303" rx="8" ry="4" fill="#F0563F" />
      </g>
    );
  }
  if (face === 'dizzy') {
    // Round loser only: big eye whites with bold, legible spirals (never X eyes).
    return (
      <g className="pd-face">
        {cheeks}
        <circle cx="162" cy="248" r="26" fill="#FFFDF4" stroke="#10284A" strokeWidth="8" />
        <circle cx="238" cy="248" r="26" fill="#FFFDF4" stroke="#10284A" strokeWidth="8" />
        <path d={spiralPath(162, 248, 2.4, 19.5, 1.85)} fill="none" stroke="#10284A" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        <path d={spiralPath(238, 248, 2.4, 19.5, 1.85)} fill="none" stroke="#10284A" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M180 294q9-11 18 0t18 0" fill="none" stroke="#10284A" strokeWidth="8" strokeLinecap="round" />
      </g>
    );
  }
  if (face === 'surprised') {
    // Clash bounce-back: wide eyes, raised brows and a small round mouth.
    return (
      <g className="pd-face">
        {cheeks}
        <circle cx="162" cy="250" r="24" fill="#FFFDF4" stroke="#10284A" strokeWidth="8" />
        <circle cx="238" cy="250" r="24" fill="#FFFDF4" stroke="#10284A" strokeWidth="8" />
        <circle cx="158" cy="252" r="6.2" fill="#10284A" />
        <circle cx="242" cy="252" r="6.2" fill="#10284A" />
        <circle cx="156" cy="249" r="2.2" fill="#fff" />
        <circle cx="240" cy="249" r="2.2" fill="#fff" />
        <path d="M136 212q22-15 48-7M216 205q26-8 48 7" fill="none" stroke="#10284A" strokeWidth="8" strokeLinecap="round" />
        <ellipse cx="200" cy="296" rx="11" ry="13" fill="#10284A" />
      </g>
    );
  }
  if (face === 'happy') {
    return (
      <g className="pd-face">
        {cheeks}
        <path d="M142 252q22-26 44 0M214 252q22-26 44 0" fill="none" stroke="#10284A" strokeWidth="10" strokeLinecap="round" />
        <path d="M176 282q24-2 48 0-4 34-24 36-20-2-24-36Z" fill="#10284A" />
        <ellipse cx="200" cy="308" rx="10" ry="5" fill="#FF7A8A" />
      </g>
    );
  }
  // face === 'x' — only the final match loss.
  return (
    <g className="pd-face">
      {cheeks}
      <path d="M148 232l32 32M180 232l-32 32M220 232l32 32M252 232l-32 32" fill="none" stroke="#10284A" strokeWidth="10" strokeLinecap="round" />
      <ellipse cx="200" cy="294" rx="11" ry="9" fill="#10284A" />
    </g>
  );
}

function NimbusArt({ pose, face, knockedAction }: { pose: FighterPose; face: FighterFace; knockedAction?: Action | null }) {
  return (
    <svg className="pd-fighter__svg pd-nimbus" viewBox="0 0 400 400" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="pdNimbusFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9BE9FF" />
          <stop offset=".52" stopColor="#38B6FF" />
          <stop offset="1" stopColor="#1B7BE0" />
        </linearGradient>
        <pattern id="pdNimbusDots" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="2.1" fill="#0B2B54" opacity=".2" />
        </pattern>
      </defs>

      <ellipse className="pd-fighter__shadow" cx="198" cy="370" rx="124" ry="17" fill="#10284A" opacity=".16" />

      {/* back arm (behind body) */}
      <g className="pd-arm pd-arm-back pd-nimbus__arm-back">
        <path d="M116 262C88 262 68 250 54 230" fill="none" stroke="#10284A" strokeWidth="32" strokeLinecap="round" />
        <path d="M116 262C88 262 68 250 54 230" fill="none" stroke="#7FD2FF" strokeWidth="16" strokeLinecap="round" />
        <circle cx="52" cy="226" r="18" fill="#7FD2FF" stroke="#10284A" strokeWidth="9" />
      </g>

      {/* storm tail */}
      <g className="pd-nimbus__tail">
        <path d="M102 300C58 316 18 286 22 240" fill="none" stroke="#10284A" strokeWidth="34" strokeLinecap="round" />
        <path d="M102 300C58 316 18 286 22 240" fill="none" stroke="#9BE9FF" strokeWidth="18" strokeLinecap="round" />
      </g>

      {/* lightning horns — white / pale blue, never amber */}
      <g className="pd-nimbus__horns">
        <path d="M124 196 96 110l34 14-16-72 40 42 30-18-10 122Z" fill="#F4FCFF" stroke="#10284A" strokeWidth="10" strokeLinejoin="round" />
        <path d="M128 174l-14-50" fill="none" stroke="#7FD2FF" strokeWidth="7" strokeLinecap="round" />
        <path d="M236 190l6-100 24 28 28-58 4 64 36-10-38 88Z" fill="#F4FCFF" stroke="#10284A" strokeWidth="10" strokeLinejoin="round" />
        <path d="M264 168l10-48" fill="none" stroke="#7FD2FF" strokeWidth="7" strokeLinecap="round" />
      </g>

      {/* paper stars */}
      <g className="pd-nimbus__stars" fill="#FFF8E8" stroke="#10284A" strokeWidth="5" strokeLinejoin="round">
        <path d="M46 158l5 11 12 2-9 8 2 12-10-6-11 6 2-12-9-8 12-2z" />
        <path d="M358 128l4 9 10 2-7 7 2 10-9-5-9 5 2-10-7-7 10-2z" />
      </g>

      {/* cloud body */}
      <g className="pd-nimbus__body">
        <path d={NIMBUS_BODY} fill="url(#pdNimbusFill)" stroke="#10284A" strokeWidth="10" strokeLinejoin="round" />
        <path d={NIMBUS_BODY} fill="url(#pdNimbusDots)" />
        <ellipse cx="200" cy="308" rx="84" ry="30" fill="#FFFFFF" opacity=".24" />
        <NimbusFace face={face} />
      </g>

      {/* front arm */}
      <g className="pd-arm pd-arm-front pd-nimbus__arm-front">
        <path d="M306 268C334 272 352 286 364 306" fill="none" stroke="#10284A" strokeWidth="34" strokeLinecap="round" />
        <path d="M306 268C334 272 352 286 364 306" fill="none" stroke="#9BE9FF" strokeWidth="18" strokeLinecap="round" />
        <circle cx="366" cy="308" r="18" fill="#9BE9FF" stroke="#10284A" strokeWidth="9" />
      </g>

      {pose === 'strike' || pose === 'charge' || pose === 'guard' ? (
        <MoveProp pose={pose} />
      ) : knockedAction ? (
        <KnockedProp action={knockedAction} />
      ) : null}
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   EMBER                                    */
/* -------------------------------------------------------------------------- */

const EMBER_RAYS = Array.from({ length: 12 }, (_, i) => {
  const cx = 200;
  const cy = 214;
  const inner = 96;
  const outer = 170;
  const angle = (-90 + i * 30) * (Math.PI / 180);
  const half = 9.5 * (Math.PI / 180);
  const tip = { x: cx + Math.cos(angle) * outer, y: cy + Math.sin(angle) * outer };
  const a = { x: cx + Math.cos(angle - half) * inner, y: cy + Math.sin(angle - half) * inner };
  const b = { x: cx + Math.cos(angle + half) * inner, y: cy + Math.sin(angle + half) * inner };
  return {
    d: `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${tip.x.toFixed(1)} ${tip.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}Z`,
    fill: [
      'var(--ember-main, #F0563F)',
      'var(--ember-pale, #FFD2B8)',
      'var(--ember-dark, #EE4B6A)',
      'var(--ember-pale, #FFD2B8)',
    ][i % 4] as string,
  };
});

function EmberMuzzle({ face }: { face: FighterFace }) {
  let mouth: ReactNode;
  if (face === 'calm') {
    mouth = <path d="M188 258q14 11 28 0" fill="none" stroke="#10284A" strokeWidth="7" strokeLinecap="round" />;
  } else if (face === 'focused') {
    mouth = <path d="M190 260q12-5 24 0" fill="none" stroke="#10284A" strokeWidth="7" strokeLinecap="round" />;
  } else if (face === 'fierce') {
    mouth = (
      <>
        <path d="M184 253q18-7 36 0-4 22-18 24-14-2-18-24Z" fill="#10284A" />
        <ellipse cx="202" cy="270" rx="7" ry="3.5" fill="var(--ember-rose, #FF7A8A)" />
      </>
    );
  } else if (face === 'dizzy') {
    mouth = <path d="M186 260q8-8 16 0t16 0" fill="none" stroke="#10284A" strokeWidth="7" strokeLinecap="round" />;
  } else if (face === 'surprised') {
    mouth = <ellipse cx="202" cy="259" rx="9" ry="10" fill="#10284A" />;
  } else if (face === 'happy') {
    mouth = (
      <>
        <path d="M184 254q18-2 36 0-4 28-18 30-14-2-18-30Z" fill="#10284A" />
        <ellipse cx="202" cy="277" rx="8" ry="4.5" fill="var(--ember-rose, #FF7A8A)" />
      </>
    );
  } else {
    mouth = <ellipse cx="202" cy="262" rx="9" ry="8" fill="#10284A" />;
  }
  return (
    <g className="pd-ember__muzzle">
      <ellipse cx="202" cy="252" rx="40" ry="27" fill="var(--ember-cream, #FFF2D8)" stroke="#10284A" strokeWidth="8" />
      <path d="M193 241q9-7 18 0-4 10-9 11-5-1-9-11Z" fill="#10284A" />
      {mouth}
    </g>
  );
}

function EmberFace({ face }: { face: FighterFace }) {
  const cheeks = (
    <>
      <ellipse cx="148" cy="236" rx="13" ry="8" fill="var(--ember-rose, #FF7A8A)" opacity={face === 'happy' ? 0.68 : 0.5} />
      <ellipse cx="256" cy="236" rx="13" ry="8" fill="var(--ember-rose, #FF7A8A)" opacity={face === 'happy' ? 0.68 : 0.5} />
    </>
  );
  const muzzle = <EmberMuzzle face={face} />;

  if (face === 'calm' || face === 'focused' || face === 'fierce') {
    const narrow = face === 'focused';
    return (
      <g className="pd-face">
        {cheeks}
        {muzzle}
        <ellipse cx="172" cy={narrow ? 208 : 204} rx="19" ry={narrow ? 21 : 24} fill="#FFFDF4" stroke="#10284A" strokeWidth="7" />
        <ellipse cx="232" cy={narrow ? 208 : 204} rx="19" ry={narrow ? 21 : 24} fill="#FFFDF4" stroke="#10284A" strokeWidth="7" />
        <circle cx="178" cy={narrow ? 210 : 206} r="8.5" fill="#10284A" />
        <circle cx="238" cy={narrow ? 210 : 206} r="8.5" fill="#10284A" />
        <circle cx="175" cy={narrow ? 206 : 202} r="2.8" fill="#fff" />
        <circle cx="235" cy={narrow ? 206 : 202} r="2.8" fill="#fff" />
        {face === 'fierce' ? (
          <path d="M148 177l40 17M256 177l-40 17" fill="none" stroke="#10284A" strokeWidth="9" strokeLinecap="round" />
        ) : face === 'focused' ? (
          <path d="M150 180l36 14M254 180l-36 14" fill="none" stroke="#10284A" strokeWidth="8" strokeLinecap="round" />
        ) : (
          <path d="M152 180q16-8 34-2M250 180q-16-8-34-2" fill="none" stroke="#10284A" strokeWidth="6.5" strokeLinecap="round" />
        )}
      </g>
    );
  }
  if (face === 'dizzy') {
    // Round loser only: bigger eye whites with bold, legible spirals (never pupils, never X eyes).
    return (
      <g className="pd-face">
        {cheeks}
        {muzzle}
        <circle cx="170" cy="206" r="25" fill="#FFFDF4" stroke="#10284A" strokeWidth="7.5" />
        <circle cx="234" cy="206" r="25" fill="#FFFDF4" stroke="#10284A" strokeWidth="7.5" />
        <path d={spiralPath(170, 206, 2.4, 18.5, 1.85)} fill="none" stroke="#10284A" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d={spiralPath(234, 206, 2.4, 18.5, 1.85)} fill="none" stroke="#10284A" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    );
  }
  if (face === 'surprised') {
    // Clash bounce-back: wide eyes, raised brows and a small round mouth.
    return (
      <g className="pd-face">
        {cheeks}
        {muzzle}
        <circle cx="170" cy="204" r="23" fill="#FFFDF4" stroke="#10284A" strokeWidth="7" />
        <circle cx="234" cy="204" r="23" fill="#FFFDF4" stroke="#10284A" strokeWidth="7" />
        <circle cx="174" cy="206" r="6.2" fill="#10284A" />
        <circle cx="230" cy="206" r="6.2" fill="#10284A" />
        <circle cx="172" cy="203" r="2.2" fill="#fff" />
        <circle cx="228" cy="203" r="2.2" fill="#fff" />
        <path d="M146 172q20-12 40-6M218 166q22-6 40 6" fill="none" stroke="#10284A" strokeWidth="7.5" strokeLinecap="round" />
      </g>
    );
  }
  if (face === 'happy') {
    return (
      <g className="pd-face">
        {cheeks}
        {muzzle}
        <path d="M150 212q22-26 44 0M210 212q22-26 44 0" fill="none" stroke="#10284A" strokeWidth="9" strokeLinecap="round" />
      </g>
    );
  }
  // face === 'x' — only the final match loss.
  return (
    <g className="pd-face">
      {cheeks}
      {muzzle}
      <path d="M156 190l32 32M188 190l-32 32M216 190l32 32M248 190l-32 32" fill="none" stroke="#10284A" strokeWidth="9.5" strokeLinecap="round" />
    </g>
  );
}

function EmberArt({ pose, face, knockedAction, bot }: { pose: FighterPose; face: FighterFace; knockedAction?: Action | null; bot?: BotId | null }) {
  // One gradient per palette: a page can show Ember and a bot skin at the same time.
  const faceId = `pdEmberFace-${bot ?? 'ember'}`;
  return (
    <svg className="pd-fighter__svg pd-ember" viewBox="0 0 400 400" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={faceId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--ember-grad-a, #FF9F7A)" />
          <stop offset=".55" stopColor="var(--ember-grad-m, #F86A58)" />
          <stop offset="1" stopColor="var(--ember-grad-b, #E8455A)" />
        </linearGradient>
        <pattern id="pdEmberDots" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="2.1" fill="#3B0B2E" opacity=".2" />
        </pattern>
      </defs>

      <ellipse className="pd-fighter__shadow" cx="200" cy="370" rx="116" ry="17" fill="#3B0B2E" opacity=".18" />

      {/* Ember faces left, toward Nimbus: mirror the local right-facing art. */}
      <g transform="translate(400 0) scale(-1 1)">
        {/* back arm */}
        <g className="pd-arm pd-arm-back pd-ember__arm-back">
          <path d="M142 262C118 266 98 278 84 296" fill="none" stroke="#10284A" strokeWidth="30" strokeLinecap="round" />
          <path d="M142 262C118 266 98 278 84 296" fill="none" stroke="var(--ember-main, #F0563F)" strokeWidth="16" strokeLinecap="round" />
          <circle cx="82" cy="298" r="16" fill="var(--ember-light, #FFB08A)" stroke="#10284A" strokeWidth="8" />
        </g>

        {/* brush tail */}
        <g className="pd-ember__tail">
          <path d="M126 318C74 344 22 318 26 268 48 292 72 284 66 250 94 278 114 288 132 300Z" fill="var(--ember-main, #F0563F)" stroke="#10284A" strokeWidth="10" strokeLinejoin="round" />
          <path d="M108 312C76 322 48 304 44 282 62 296 84 292 92 274 102 292 106 300 116 304Z" fill="var(--ember-pale, #FFD2B8)" />
        </g>

        {/* sun-ray mane — coral, rose and cream only */}
        <g className="pd-ember__rays">
          {EMBER_RAYS.map((ray, i) => (
            <path key={i} d={ray.d} fill={ray.fill} stroke="#10284A" strokeWidth="8" strokeLinejoin="round" />
          ))}
        </g>

        {/* fox ears */}
        <g className="pd-ember__ears">
          <path d="M152 142 122 62l78 48Z" fill="var(--ember-main, #F0563F)" stroke="#10284A" strokeWidth="10" strokeLinejoin="round" />
          <path d="M156 128l-16-38 40 22Z" fill="var(--ember-inner, #FFE6D8)" />
          <path d="M248 142 278 62l-78 48Z" fill="var(--ember-main, #F0563F)" stroke="#10284A" strokeWidth="10" strokeLinejoin="round" />
          <path d="M244 128l16-38-40 22Z" fill="var(--ember-inner, #FFE6D8)" />
        </g>

        {/* sun face rings */}
        <circle cx="200" cy="214" r="98" fill="var(--ember-main, #F0563F)" stroke="#10284A" strokeWidth="10" />
        <circle cx="200" cy="214" r="84" fill="var(--ember-light, #FFB08A)" stroke="#10284A" strokeWidth="8" />
        <circle cx="200" cy="214" r="70" fill={`url(#${faceId})`} stroke="#10284A" strokeWidth="9" />
        <circle cx="200" cy="214" r="70" fill="url(#pdEmberDots)" />
        <EmberFace face={face} />

        {/* front arm */}
        <g className="pd-arm pd-arm-front pd-ember__arm-front">
          <path d="M258 262C282 268 302 278 320 290" fill="none" stroke="#10284A" strokeWidth="30" strokeLinecap="round" />
          <path d="M258 262C282 268 302 278 320 290" fill="none" stroke="var(--ember-main, #F0563F)" strokeWidth="16" strokeLinecap="round" />
          <circle cx="324" cy="292" r="17" fill="var(--ember-light, #FFB08A)" stroke="#10284A" strokeWidth="8" />
        </g>

        {bot ? <EmberAccessory bot={bot} /> : null}

        {pose === 'strike' || pose === 'charge' || pose === 'guard' ? (
        <MoveProp pose={pose} />
      ) : knockedAction ? (
        <KnockedProp action={knockedAction} />
      ) : null}
      </g>
    </svg>
  );
}


/** One accessory per Ladder bot, on top of the tinted Ember art (local right-facing coordinates). */
function EmberAccessory({ bot }: { bot: BotId }) {
  if (bot === 'ROOKIE') {
    return (
      <g className="pd-ember__accessory pd-ember__cap" data-accessory="cap">
        <path d="M146 148Q146 92 200 90Q254 92 254 148Z" fill="var(--ember-main, #F0563F)" stroke="#10284A" strokeWidth="9" strokeLinejoin="round" />
        <path d="M200 90v58" fill="none" stroke="#10284A" strokeWidth="5" opacity=".35" />
        <path d="M244 140Q300 136 312 152Q302 164 246 156Z" fill="var(--ember-dark, #EE4B6A)" stroke="#10284A" strokeWidth="8" strokeLinejoin="round" />
        <circle cx="200" cy="88" r="9" fill="var(--ember-cream, #FFF2D8)" stroke="#10284A" strokeWidth="6" />
        <path d="M200 80q18-18 34-8M200 80q-18-18-34-8" fill="none" stroke="#10284A" strokeWidth="6" strokeLinecap="round" />
      </g>
    );
  }
  if (bot === 'ANALYST') {
    return (
      <g className="pd-ember__accessory pd-ember__glasses" data-accessory="glasses" fill="rgba(255,253,244,.16)" stroke="#10284A" strokeWidth="7">
        <circle cx="171" cy="206" r="25" />
        <circle cx="233" cy="206" r="25" />
        <path d="M196 204q7-7 12 0" fill="none" strokeLinecap="round" />
        <path d="M146 204l-16-5M258 204l16-5" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  // HOUSE: a tall top hat.
  return (
    <g className="pd-ember__accessory pd-ember__tophat" data-accessory="tophat">
      <path d="M160 116L168 20Q200 8 232 20L240 116Z" fill="var(--ember-dark, #EE4B6A)" stroke="#10284A" strokeWidth="10" strokeLinejoin="round" />
      <path d="M163 96h74l3 20h-80z" fill="var(--ember-rose, #FF7A8A)" stroke="#10284A" strokeWidth="6" strokeLinejoin="round" />
      <rect x="136" y="110" width="128" height="24" rx="12" fill="var(--ember-dark, #EE4B6A)" stroke="#10284A" strokeWidth="10" />
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   Fighter                                  */
/* -------------------------------------------------------------------------- */

export interface FighterProps {
  side: FighterSide;
  pose: FighterPose;
  /** Body stance while in a move pose: windup, lunge, brace or press. */
  stance?: FighterStance | null;
  /** The played move cracked/knocked away after the freeze (round loser or clash bounce). */
  knockedAction?: Action | null;
  /** Ladder rival bot that gives Ember a distinct palette + one accessory. */
  bot?: BotId | null;
  tokens?: ArmedTokenView[];
  className?: string;
  testId?: string;
  /** Override the accessible label (e.g. final result: "wins the match"). */
  label?: string;
}

function defaultLabel(name: string, pose: FighterPose): string {
  switch (pose) {
    case 'idle':
      return `${name}, ready`;
    case 'locked':
      return `${name}, locked in`;
    case 'strike':
    case 'charge':
    case 'guard':
      return `${name} plays ${pose.toUpperCase()}`;
    case 'hit':
      return `${name} is hit and dizzy`;
    case 'bump':
      return `${name} bounces back, surprised`;
    case 'win':
      return `${name} is celebrating`;
    case 'lost':
      return `${name} lost`;
  }
}

/**
 * Paper-cut fighter. P1 NIMBUS (blue cloud creature) on the left, P2 EMBER (coral sun-fox) on the right,
 * both facing the center. The same DOM is rendered for every hidden pick; only `pose` changes when
 * the engine publicly locks or reveals.
 */
export function Fighter({ side, pose, stance = null, knockedAction = null, bot = null, tokens, className, testId, label }: FighterProps) {
  const identity = fighterAt(side === 'p1' ? 0 : 1);
  const face = faceForPose(pose);
  const botLabel = bot === 'HOUSE' ? 'House' : bot === 'ANALYST' ? 'Analyst' : bot === 'ROOKIE' ? 'Rookie' : null;
  const aria = label ?? defaultLabel(botLabel ? `${botLabel} bot ${identity.name}` : identity.name, pose);
  return (
    <div
      className={cn('pd-fighter', `pd-fighter--${side}`, `pd-fighter--${identity.id}`, className)}
      data-pose={pose}
      data-face={face}
      data-stance={stance ?? undefined}
      data-bot={bot ?? undefined}
      data-testid={testId}
    >
      <div className="pd-fighter__move">
        <div className="pd-fighter__wobble">
          <div className="pd-fighter__art" role="img" aria-label={aria}>
            {identity.id === 'nimbus' ? (
              <NimbusArt pose={pose} face={face} knockedAction={knockedAction} />
            ) : (
              <EmberArt pose={pose} face={face} knockedAction={knockedAction} bot={bot} />
            )}
          </div>
        </div>
        {tokens?.map((token) => (
          <TellToken key={token.key} token={token} />
        ))}
      </div>
    </div>
  );
}
