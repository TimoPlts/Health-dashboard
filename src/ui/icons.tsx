import type { SVGProps } from "react";

/** Original line-icon set, 24px grid, 1.75 stroke. No emoji anywhere in the UI. */
const paths = {
  today: <><circle cx="12" cy="12" r="8.25" /><path d="M12 7.5v4.5l3 2" /></>,
  sleep: <path d="M19.5 14.6A7.75 7.75 0 0 1 9.4 4.5a7.75 7.75 0 1 0 10.1 10.1Z" />,
  training: <><path d="M6.5 7v10M17.5 7v10M3.75 9.5v5M20.25 9.5v5M6.5 12h11" /></>,
  trends: <><path d="M4 19.25h16" /><path d="m5 15 4.25-4.5 3.5 3 6.25-6.75" /><path d="M15 6.75h4v4" /></>,
  settings: <><circle cx="12" cy="12" r="2.75" /><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l1.85-1.45-1.9-3.3-2.2.85a7.6 7.6 0 0 0-2.6-1.5L14.2 2.75h-3.8l-.35 2.35a7.6 7.6 0 0 0-2.6 1.5l-2.2-.85-1.9 3.3L5.2 10.5a7.6 7.6 0 0 0 0 3l-1.85 1.45 1.9 3.3 2.2-.85a7.6 7.6 0 0 0 2.6 1.5l.35 2.35h3.8l.35-2.35a7.6 7.6 0 0 0 2.6-1.5l2.2.85 1.9-3.3Z" /></>,
  heart: <path d="M12 20s-7.25-4.35-7.25-10A4.25 4.25 0 0 1 12 7.1 4.25 4.25 0 0 1 19.25 10c0 5.65-7.25 10-7.25 10Z" />,
  pulse: <path d="M3 12h4l2-5 4 10 2-5h6" />,
  lungs: <><path d="M12 4v7" /><path d="M12 11c-1.5 0-2.5-1.5-4-3-2-2-4 0-4 3v6c0 2 2 3 4 2l2-1c1-.5 2-1.5 2-3Z" /><path d="M12 11c1.5 0 2.5-1.5 4-3 2-2 4 0 4 3v6c0 2-2 3-4 2l-2-1c-1-.5-2-1.5-2-3Z" /></>,
  drop: <path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5Z" />,
  thermo: <><path d="M10 14.2V5a2 2 0 1 1 4 0v9.2a3.75 3.75 0 1 1-4 0Z" /><path d="M12 10v6" /></>,
  flame: <path d="M12 21a6.5 6.5 0 0 0 6.5-6.5c0-4.5-4-6-4-10.5-3 1.5-4.5 4-4.5 6.5-1-.5-1.5-1.5-1.5-3-2 2-3 4.5-3 7A6.5 6.5 0 0 0 12 21Z" />,
  steps: <><path d="M7.5 3.75c1.8 0 2.75 2 2.75 4.5S9 13 7.5 13 4.75 11 4.75 8.25 5.7 3.75 7.5 3.75Z" /><path d="M5.25 16h4.5M16.5 7.75c1.8 0 2.75 2 2.75 4.5S18 17 16.5 17s-2.75-2-2.75-4.75S14.7 7.75 16.5 7.75Z" /><path d="M14.25 20h4.5" /></>,
  chevronRight: <path d="m9.5 6 6 6-6 6" />,
  chevronLeft: <path d="m14.5 6-6 6 6 6" />,
  sync: <><path d="M4.5 12a7.5 7.5 0 0 1 13-5.1L19.5 9" /><path d="M19.5 4.5V9H15" /><path d="M19.5 12a7.5 7.5 0 0 1-13 5.1L4.5 15" /><path d="M4.5 19.5V15H9" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  alert: <><path d="M12 4 2.75 19.5h18.5Z" /><path d="M12 10v4M12 17h.01" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" /><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" /></>,
  clock: <><circle cx="12" cy="12" r="8.25" /><path d="M12 7.5V12h4" /></>,
  recovery: <><path d="M12 20.25a8.25 8.25 0 1 1 8.25-8.25" /><path d="M20.25 12 17.5 9.5M20.25 12l2.5-2.5" /><path d="m8.75 12 2.25 2.25 4.25-4.5" /></>,
  bolt: <path d="M13.25 3 5.5 13.25h6L10.75 21l7.75-10.25h-6Z" />,
  body: <><circle cx="12" cy="5.25" r="2.25" /><path d="M6 9.25h12M12 9.25v5.5M12 14.75 8.75 21M12 14.75 15.25 21" /></>,
  wave: <path d="M2.75 12c1.5 0 1.5-4.5 3-4.5s1.5 9 3 9 1.5-9 3-9 1.5 9 3 9 1.5-4.5 3-4.5 1.5 4.5 3 4.5" />,
  calendar: <><rect x="3.75" y="5.25" width="16.5" height="15" rx="3" /><path d="M3.75 9.75h16.5M8.25 3v4.5M15.75 3v4.5" /></>,
  info: <><circle cx="12" cy="12" r="8.25" /><path d="M12 11v5M12 8h.01" /></>,
  close: <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />,
  eyeOff: <><path d="M3.75 3.75 20.25 20.25" /><path d="M10.6 6.1A9.6 9.6 0 0 1 12 6c5.25 0 8.25 6 8.25 6a14.7 14.7 0 0 1-2.4 3.2M6.6 7.6A14.4 14.4 0 0 0 3.75 12s3 6 8.25 6a8.8 8.8 0 0 0 4.4-1.15" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>,
  grid: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.75" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.75" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.75" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.75" /></>,
  food: <><path d="M7 3.5v6.25a2.25 2.25 0 0 0 4.5 0V3.5M9.25 3.5V21" /><path d="M16.75 21V3.5c-1.9.6-3 2.7-3 5.5 0 2.5.9 4 3 4.5" /></>,
  barcode: <><path d="M4 6v12M7 6v12M10.5 6v12M13 6v12M16.5 6v12M20 6v12" /></>,
  scan: <><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" /><path d="M8 9v6M11 9v6M13.5 9v6M16 9v6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="10.75" cy="10.75" r="6.25" /><path d="m15.5 15.5 4.25 4.25" /></>,
  star: <path d="m12 3.75 2.5 5.2 5.7.75-4.15 3.95 1.05 5.65L12 16.55 6.9 19.3l1.05-5.65L3.8 9.7l5.7-.75Z" />,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2.5" /><path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>,
  trash: <><path d="M4.5 7h15M9.5 7V4.75h5V7M6.5 7l.9 12.25h9.2L17.5 7" /><path d="M10.25 10.5v5.5M13.75 10.5v5.5" /></>,
  more: <><circle cx="6" cy="12" r="1.1" /><circle cx="12" cy="12" r="1.1" /><circle cx="18" cy="12" r="1.1" /></>,
  flash: <path d="M13.5 3 6 13h5.5l-1 8L18 11h-5.5Z" />,
  camera: <><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.25L9.5 4.75h5L16.25 7h2.25A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z" /><circle cx="12" cy="12.75" r="3.25" /></>,
  edit: <><path d="M4.5 19.5h4l10-10a2.83 2.83 0 0 0-4-4l-10 10Z" /><path d="m13.5 6.5 4 4" /></>,
  stopwatch: <><circle cx="12" cy="13.5" r="7.25" /><path d="M12 13.5V9.75M9.75 2.75h4.5M18.5 6.75l1.25-1.25" /></>,
  pill: <g transform="rotate(-45 12 12)"><rect x="3.5" y="8.5" width="17" height="7" rx="3.5" /><path d="M12 8.5v7" /></g>,
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22, strokeWidth = 1.75, ...rest }: { name: IconName; size?: number; strokeWidth?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {paths[name]}
    </svg>
  );
}
