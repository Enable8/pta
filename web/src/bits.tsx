import { useState } from 'react';
import type { ReactNode } from 'react';
import Markdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { JsonValue } from '../../server/shapes.ts';
import { Icon } from './icons.tsx';

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const cell = (value: JsonValue | undefined) => (value === undefined || value === null ? '' : typeof value === 'string' ? value : JSON.stringify(value));
export const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const Text = ({ children, components }: { children: string; components?: Components }) => <div className="text"><Markdown remarkPlugins={[remarkGfm]} components={components}>{children}</Markdown></div>;
export const Failed = ({ error }: { error: string | null }) => (error ? <p className="error" role="alert">{error}</p> : null);
export const Back = ({ to, onClick }: { to: string; onClick: () => void }) => <button type="button" className="back" onClick={onClick}><Icon name="back" /><span>{to}</span></button>;

/** One line that opens. What it holds is drawn only once it is open. */
export function Fold({ name, children, open: first = false, className = '' }: { name: ReactNode; children: ReactNode; open?: boolean; className?: string }) {
  const [open, set] = useState(first);
  return <div className={`fold ${open ? 'is-open' : ''} ${className}`}><button type="button" className="fold-name" aria-expanded={open} onClick={() => set(!open)}><Icon name="right" size={14} /><span>{name}</span></button>{open && <div className="fold-body">{children}</div>}</div>;
}
