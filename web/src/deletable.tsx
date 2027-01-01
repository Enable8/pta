import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { messageOf } from '../../server/shapes.ts';
import { send } from './api.ts';
import { Failed } from './bits.tsx';
import { Icon } from './icons.tsx';

// Beside the dots, or on their other side when the window ends there.
const place = (it: HTMLElement) => {
  const at = it.previousElementSibling?.getBoundingClientRect();
  if (at) {
    it.style.left = `${at.right + 180 > innerWidth ? at.left - 170 : at.right + 10}px`;
    it.style.top = `${Math.min(at.top - 4, innerHeight - 52)}px`;
  }
};
/** A row with three dots that open a menu to delete it. The question takes the place of the row. */
export function Deletable({
  name,
  path,
  question,
  onDeleted,
  children,
}: {
  name: string;
  path: string;
  question: string;
  onDeleted: () => void;
  children: ReactNode;
}) {
  const menu = useId(),
    [asks, ask] = useState(false),
    [busy, setBusy] = useState(false),
    [error, fail] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    fail(null);
    try {
      await send(path, undefined, 'DELETE');
      onDeleted();
    } catch (error_) {
      fail(messageOf(error_));
      setBusy(false);
    }
  };
  if (asks) {
    return (
      <div className="chat-entry chat-delete" role="group" aria-label={`Delete ${name}`}>
        <span className="chat-name">{name}</span>
        <span className="soft">{question}</span>
        <Failed error={error} />
        <div className="buttons">
          <button type="button" className="btn" disabled={busy} onClick={() => void remove()}>
            {busy ? 'Deleting' : 'Delete'}
          </button>
          <button
            type="button"
            className="btn"
            autoFocus
            disabled={busy}
            onClick={() => {
              ask(false);
              fail(null);
            }}
          >
            Keep
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="chat-row">
      {children}
      <button type="button" className="tool" aria-label={`More for ${name}`} aria-haspopup="menu" popoverTarget={menu}>
        <Icon name="more" />
      </button>
      <div
        id={menu}
        className="menu"
        role="menu"
        popover="auto"
        onBeforeToggle={(e) => place(e.currentTarget)}
        onToggle={(e) => {
          if (e.newState === 'open') {
            e.currentTarget.querySelector('button')?.focus();
          }
        }}
      >
        <button type="button" role="menuitem" className="is-bad" onClick={() => ask(true)}>
          Delete
        </button>
      </div>
    </div>
  );
}
