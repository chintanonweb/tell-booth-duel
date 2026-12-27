import type { SVGProps } from 'react';
import type { BotId } from '../game/types';
import { cn } from '../lib/misc';

type IconProps = SVGProps<SVGSVGElement>;

function base(props: IconProps) {
  const { className, ...rest } = props;
  return {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    focusable: 'false' as const,
    className: cn('h-6 w-6 shrink-0', className),
    ...rest,
  };
}

/* ---------------------------- Game action icons --------------------------- */

/** STRIKE — a lightning bolt. */
export function StrikeIcon(props: IconProps) {
  const { className, ...rest } = props;
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable="false" className={cn('h-6 w-6 shrink-0', className)} {...rest}>
      <path d="M13.6 1.6 4.3 13.5c-.3.4 0 .9.5.9h4.7l-1.4 7.2c-.1.6.7 1 1.1.5l9.4-12.4c.3-.4 0-.9-.5-.9h-4.9l1.4-6.3c.1-.6-.6-.9-1-.4Z" />
    </svg>
  );
}

/** CHARGE — a pulsing orb with orbit arcs. */
export function ChargeIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="3.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="6.6" />
      <path d="M4.2 8.3C5.7 4.9 9.3 3 12 3" />
      <path d="M19.8 15.7C18.3 19.1 14.7 21 12 21" />
      <path d="M19.4 7.2 21 5.6M4.6 16.8 3 18.4" />
    </svg>
  );
}

/** GUARD — a shield. */
export function GuardIcon(props: IconProps) {
  const { className, ...rest } = props;
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable="false" className={cn('h-6 w-6 shrink-0', className)} {...rest}>
      <path d="M12 1.9 19.9 4.8v6.4c0 5.1-3.3 8.8-7.9 11.1C7.4 20 4.1 16.3 4.1 11.2V4.8L12 1.9Z" />
      <path d="m8.3 11.7 2.6 2.6 4.8-5.1" fill="none" stroke="#0a1026" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ActionIcon({ action, className }: { action: 'STRIKE' | 'CHARGE' | 'GUARD'; className?: string }) {
  if (action === 'STRIKE') return <StrikeIcon className={className} />;
  if (action === 'CHARGE') return <ChargeIcon className={className} />;
  return <GuardIcon className={className} />;
}

/* ------------------------------- UI icons -------------------------------- */

export function CrownIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 8.2 7.4 12 12 5l4.6 7L21 8.2l-1.8 9.6H4.8L3 8.2Z" fill="currentColor" stroke="none" />
      <path d="M5 20h14" />
    </svg>
  );
}

export function SoundOnIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 9.5h3.4L12 5.4v13.2l-4.6-4.1H4V9.5Z" />
      <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
      <path d="M18.2 6.4a8 8 0 0 1 0 11.2" />
    </svg>
  );
}

export function SoundOffIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 9.5h3.4L12 5.4v13.2l-4.6-4.1H4V9.5Z" />
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
    </svg>
  );
}

export function ExpandIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </svg>
  );
}

export function BackIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M15 5 8 12l7 7" />
    </svg>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 12h15M13 6l6 6-6 6" />
    </svg>
  );
}

export function GearIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.8v2.4M12 18.8v2.4M4.5 7.2l2 1.2M17.5 15.6l2 1.2M4.5 16.8l2-1.2M17.5 8.4l2-1.2" />
      <circle cx="12" cy="12" r="7.2" />
    </svg>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.2" />
      <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7M12 14.5v2.5" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m5 12.5 4.4 4.3L19 6.8" />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="9" cy="8.2" r="3.2" />
      <path d="M3.2 20c.5-3.4 2.8-5.2 5.8-5.2s5.3 1.8 5.8 5.2" />
      <circle cx="17" cy="9.2" r="2.5" />
      <path d="M16.4 14.8c2.4.1 4 1.7 4.4 4.4" />
    </svg>
  );
}

export function SparkleIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3.2 14 9l5.8 2L14 13l-2 5.8L10 13l-5.8-2L10 9l2-5.8Z" fill="currentColor" stroke="none" />
      <path d="M19 3.5v3M17.5 5h3M5 16.5v3M3.5 18h3" />
    </svg>
  );
}

export function EyeIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** The House — an all-seeing scouting machine. */
export function HouseBotIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4.5" y="7" width="15" height="12" rx="3" />
      <path d="M12 3.2V7M8.5 3.8 9.5 7M15.5 3.8 14.5 7" />
      <circle cx="9.2" cy="12.8" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="12.8" r="1.5" fill="currentColor" stroke="none" />
      <path d="M9.5 16.4h5" />
    </svg>
  );
}

export function BotIcon({ bot, className }: { bot: BotId; className?: string }) {
  if (bot === 'ROOKIE') return <SparkleIcon className={className} />;
  if (bot === 'ANALYST') return <EyeIcon className={className} />;
  return <HouseBotIcon className={className} />;
}

export function TrophyIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
      <path d="M7 5.5H4v2a3 3 0 0 0 3 3M17 5.5h3v2a3 3 0 0 1-3 3M12 14v4M8.5 20.5h7M9.5 18h5" />
    </svg>
  );
}

export function QueueIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 6.5h11M4 12h16M4 17.5h8" />
      <circle cx="19.2" cy="6.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="16.2" cy="17.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15" />
    </svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5" />
    </svg>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M20 11a8 8 0 0 0-14.6-4.2L4 8.5M4 4.5v4h4M4 13a8 8 0 0 0 14.6 4.2L20 15.5M20 19.5v-4h-4" />
    </svg>
  );
}

export function ShieldAlertIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2.8 20 5.7v6.2c0 5-3.3 8.6-8 10.5-4.7-1.9-8-5.5-8-10.5V5.7L12 2.8Z" />
      <path d="M12 8.2v4.2M12 15.6v.3" />
    </svg>
  );
}
