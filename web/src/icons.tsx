import type { ReactNode } from 'react';

/** On a 16 pixel grid with a 1.6 stroke. Decorative: the words beside them carry the meaning. */
const PATHS = {
  tick: <path d="M3 8.6 6.4 12 13 4.6" />,
  cross: <path d="M4 4l8 8M12 4l-8 8" />,
  more: <path d="M3.4 8h.01M8 8h.01M12.6 8h.01" strokeWidth="2.2" />,
  fill: <path d="M11.6 11.6 4.6 4.6M4.4 9.8V4.4h5.4" />,
  back: <path d="M13 8H3.5M7.2 4.2 3.4 8l3.8 3.8" />,
  down: <path d="M3.8 6.2 8 10.4l4.2-4.2" />,
  right: <path d="M6.2 3.8 10.4 8l-4.2 4.2" />,
  stop: <rect x="4.4" y="4.4" width="7.2" height="7.2" rx="1.2" />,
  sheet: (
    <>
      <path d="M4 2.8h5.4L12.4 5.8v7.4H4z" />
      <path d="M6.2 8h4M6.2 10.4h4" />
    </>
  ),
  plus: <path d="M8 3.4v9.2M3.4 8h9.2" />,
  minus: <path d="M3.4 8h9.2" />,
  web: (
    <>
      <circle cx="8" cy="8" r="5.6" />
      <path d="M2.4 8h11.2M8 2.4c-2.7 2.4-2.7 8.8 0 11.2c2.7-2.4 2.7-8.8 0-11.2" />
    </>
  ),
  up: <path d="M8 12.6V3.6M4.2 7.2 8 3.4l3.8 3.8" />,
  data: (
    <>
      <ellipse cx="8" cy="4.2" rx="4.8" ry="1.9" />
      <path d="M3.2 4.2v7.6c0 1 2.1 1.9 4.8 1.9s4.8-.9 4.8-1.9V4.2" />
      <path d="M3.2 8c0 1 2.1 1.9 4.8 1.9s4.8-.9 4.8-1.9" />
    </>
  ),
  model: (
    <>
      <path d="M8 2.2 13 5v6l-5 2.8L3 11V5z" />
      <path d="M3.2 5.1 8 7.8l4.8-2.7M8 7.8v5.8" />
    </>
  ),
  plug: (
    <>
      <path d="M6 2.4v3.2M10 2.4v3.2" />
      <path d="M4.2 5.6h7.6v2a3.8 3.8 0 0 1-7.6 0z" />
      <path d="M8 11.4v2.2" />
    </>
  ),
  train: (
    <>
      <rect x="4.4" y="4.4" width="7.2" height="7.2" rx="1.4" />
      <path d="M6.4 2.2v2.2M9.6 2.2v2.2M6.4 11.6v2.2M9.6 11.6v2.2M2.2 6.4h2.2M2.2 9.6h2.2M11.6 6.4h2.2M11.6 9.6h2.2" />
    </>
  ),
  agent: (
    <>
      <circle cx="8" cy="5.2" r="2.6" />
      <path d="M3 13.4c.4-2.7 2.4-4.2 5-4.2s4.6 1.5 5 4.2" />
    </>
  ),
  grade: <path d="m2.6 4.6 1.2 1.2 2-2.4M2.6 11l1.2 1.2 2-2.4M8.4 4.8h5M8.4 11.2h5" />,
  tool: (
    <path d="M13.2 5.2a3.4 3.4 0 0 1-4.6 3.7l-4 4a1.2 1.2 0 0 1-1.7-1.7l4-4a3.4 3.4 0 0 1 4.3-4.4L9.3 4.7l.3 1.7 1.7.3z" />
  ),
  server: (
    <>
      <rect x="2.6" y="2.8" width="10.8" height="4.4" rx="1.4" />
      <rect x="2.6" y="8.8" width="10.8" height="4.4" rx="1.4" />
      <path d="M5.2 5h.01M5.2 11h.01" strokeWidth="2" />
    </>
  ),
  copy: (
    <>
      <rect x="5.6" y="2.6" width="7.8" height="7.8" rx="1.6" />
      <path d="M10.4 10.4v1.4a1.6 1.6 0 0 1-1.6 1.6H4.2a1.6 1.6 0 0 1-1.6-1.6V7.2a1.6 1.6 0 0 1 1.6-1.6h1.4" />
    </>
  ),
  code: <path d="M4.8 4.6 1.6 8l3.2 3.4M11.2 4.6 14.4 8l-3.2 3.4M9.2 3.4 6.8 12.6" />,
  pen: <path d="M2.8 13.2l.7-3L10.7 3a1.6 1.6 0 0 1 2.3 2.3l-7.2 7.2zM9.4 4.3l2.3 2.3" />,
  settings: (
    <>
      <path
        d="M6.9 3.5L7.0 1.9L9.0 1.9L9.1 3.5L10.4 4.1L11.6 3.0L13.0 4.4L11.9 5.6L12.5 6.9L14.1 7.0L14.1 9.0L12.5 9.1L11.9 10.4L13.0 11.6L11.6 13.0L10.4 11.9L9.1 12.5L9.0 14.1L7.0 14.1L6.9 12.5L5.6 11.9L4.4 13.0L3.0 11.6L4.1 10.4L3.5 9.1L1.9 9.0L1.9 7.0L3.5 6.9L4.1 5.6L3.0 4.4L4.4 3.0L5.6 4.1z"
        strokeWidth="1.3"
      />
      <circle cx="8" cy="8" r="2" strokeWidth="1.3" />
    </>
  ),
  side: (
    <>
      <rect x="2.4" y="3" width="11.2" height="10" rx="2" />
      <path d="M6.2 3v10" />
    </>
  ),
} satisfies Record<string, ReactNode>;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

/** The mark, as drawn in designs/logos/pta.svg. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg
      className="mark-logo"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4.8 23V9.8a7.7 7.7 0 1 1 7.7 7.7" stroke="currentColor" strokeWidth="3.6" />
      <circle cx="12.5" cy="9.8" r="2.7" fill="#f2600c" />
    </svg>
  );
}
