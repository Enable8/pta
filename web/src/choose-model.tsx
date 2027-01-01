import { useId } from 'react';
import type { KeyboardEvent } from 'react';
import type { Choice } from '../../server/shapes.ts';
import { Icon } from './icons.tsx';
import { Logo } from './logo.tsx';

// OpenRouter puts the maker before the name; the logo says it already.
const short = (name: string) => name.replace(/^[^:]+: /, '');
const EFFORTS: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
// Above the button, or below it when there is more room, with their right edges in line where the window allows it.
const place = (it: HTMLElement) => {
  const at = it.previousElementSibling?.getBoundingClientRect();
  if (!at) {
    return;
  }
  const under = innerHeight - at.bottom,
    above = at.top > 260 || at.top > under,
    width = Math.min(430, innerWidth - 16);
  Object.assign(it.style, {
    right: `${Math.max(8, Math.min(innerWidth - at.right, innerWidth - width - 8))}px`,
    maxHeight: `${(above ? at.top : under) - 12}px`,
    top: above ? 'auto' : `${at.bottom + 4}px`,
    bottom: above ? `${innerHeight - at.top + 4}px` : 'auto',
  });
};
/** Up and down stay in a column, left and right go to what is chosen in the other one. */
const move = (e: KeyboardEvent<HTMLElement>) => {
  const columns = [...e.currentTarget.children],
    here = columns.findIndex((c) => c.contains(document.activeElement)),
    beside = { ArrowLeft: 0, ArrowRight: 1 }[e.key];
  if (beside !== undefined) {
    e.preventDefault();
    columns[beside]?.querySelector<HTMLElement>('[aria-checked=true]')?.focus();
    return;
  }
  const all = [...columns[Math.max(here, 0)].querySelectorAll('button')],
    at = all.findIndex((b) => b.matches(':focus')),
    to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key];
  if (to !== undefined) {
    e.preventDefault();
    all.at(to % all.length)?.focus();
  }
};
/** Without an effort the model does what it does by itself. */
export interface Chosen {
  model: string;
  effort?: string | undefined;
}
/** The model of a new chat or of an agent, and how hard it thinks. */
export function ChooseModel({
  all,
  value,
  id,
  onChange,
}: {
  all: Array<Choice>;
  value: Chosen;
  id?: string;
  onChange: (chosen: Chosen) => void;
}) {
  const menu = useId(),
    now = all.find((m) => m.id === value.model) ?? all[0];
  if (!now) {
    return null;
  }
  // A model that can also not think does not, until it is told to.
  const levels = [
      [undefined, now.efforts.includes('off') ? 'Off' : 'Default'] as const,
      ...now.efforts.filter((e) => e !== 'off').map((e) => [e, EFFORTS[e] ?? e] as const),
    ],
    effort = levels.find(([it]) => it === value.effort) ?? levels[0];
  return (
    <>
      <button
        type="button"
        id={id}
        className="model-now"
        aria-label={`Model: ${short(now.name)}${effort[0] ? `, effort: ${effort[1]}` : ''}`}
        aria-haspopup="menu"
        popoverTarget={menu}
      >
        <Logo id={now.id} />
        <span>{short(now.name)}</span>
        {effort[0] && <small>{effort[1]}</small>}
      </button>
      <div
        id={menu}
        className="menu model-menu"
        role="menu"
        aria-label="Model"
        popover="auto"
        onKeyDown={move}
        onBeforeToggle={(e) => place(e.currentTarget)}
        onToggle={(e) => {
          if (e.newState === 'open') {
            e.currentTarget.querySelector<HTMLElement>('[aria-checked=true]')?.focus();
          }
        }}
      >
        <div role="group" aria-label="Model">
          <h3>Model</h3>
          {all.map((m) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={m === now}
              key={m.id}
              onClick={() => onChange({ model: m.id, effort: m.efforts.find((e) => e === value.effort) })}
            >
              <Logo id={m.id} />
              <span>{short(m.name)}</span>
              {m === now && <Icon name="tick" />}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Effort">
          <h3>Effort</h3>
          {levels.map(([it, name]) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={it === effort[0]}
              key={name}
              popoverTarget={menu}
              popoverTargetAction="hide"
              onClick={() => onChange({ model: now.id, effort: it })}
            >
              <span>{name}</span>
              {it === effort[0] && <Icon name="tick" />}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
