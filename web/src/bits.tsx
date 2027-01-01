import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import Markdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { JsonValue } from '../../server/shapes.ts';
import { Icon } from './icons.tsx';

const MOST_ODDS = 5;
/** How likely a decision model finds each answer, the likeliest first. */
export function Odds({ odds }: { odds: Record<string, number> }) {
  const all = Object.entries(odds).sort(([, a], [, b]) => b - a),
    rest = all.length - MOST_ODDS;
  return (
    <>
      <ul className="bars is-odds">
        {all.slice(0, MOST_ODDS).map(([answer, share]) => (
          <li key={answer}>
            <span>{answer}</span>
            <i>
              <i style={{ width: `${share * 100}%` }} />
            </i>
            <b>{share > 0 && share < 0.005 ? '<1' : Math.round(share * 100)}%</b>
          </li>
        ))}
      </ul>
      {rest > 0 && <p className="soft">{rest} less likely</p>}
    </>
  );
}
export const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const cell = (value: JsonValue | undefined) =>
  value === undefined || value === null ? '' : typeof value === 'string' ? value : JSON.stringify(value);
export const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const Text = ({ children, components }: { children: string; components?: Components }) => (
  <div className="text">
    <Markdown remarkPlugins={[remarkGfm]} components={components}>
      {children}
    </Markdown>
  </div>
);
export const Failed = ({ error }: { error: string | null }) =>
  error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : null;
export const Back = ({ to, onClick }: { to: string; onClick: () => void }) => (
  <button type="button" className="back" onClick={onClick}>
    <Icon name="back" />
    <span>{to}</span>
  </button>
);

export function Copy({ text, name }: { text: string; /** What is copied, when there are several. */ name?: string }) {
  const [done, tell] = useState(false);
  useEffect(() => {
    if (!done) {
      return;
    }
    const timer = setTimeout(() => tell(false), 1500);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <button
      type="button"
      className="tool"
      aria-label={done ? 'Copied' : name ? `Copy ${name}` : 'Copy'}
      title="Copy"
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => tell(true),
          () => tell(false),
        )
      }
    >
      <Icon name={done ? 'tick' : 'copy'} />
    </button>
  );
}

/** One line that opens. What it holds is drawn only once it is open. */
export function Fold({
  name,
  children,
  open: first = false,
  className = '',
}: {
  name: ReactNode;
  children: ReactNode;
  open?: boolean;
  className?: string;
}) {
  const [open, set] = useState(first);
  return (
    <div className={`fold ${open ? 'is-open' : ''} ${className}`}>
      <button type="button" className="fold-name" aria-expanded={open} onClick={() => set(!open)}>
        <Icon name="right" size={14} />
        <span>{name}</span>
      </button>
      {open && <div className="fold-body">{children}</div>}
    </div>
  );
}
