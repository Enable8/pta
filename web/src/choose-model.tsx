import { useId } from 'react';
import type { KeyboardEvent } from 'react';
import type { Choice } from '../../server/shapes.ts';
import { Icon } from './icons.tsx';

const MAKERS = [['claude', 'claude'], ['gpt', 'openai'], ['glm', 'zai']] as const;
const Logo = ({ id }: { id: string }) => { const logo = MAKERS.find(([part]) => id.includes(part))?.[1]; return logo ? <img src={`/logos/${logo}.svg`} className={logo === 'claude' ? '' : 'dark-ink'} alt="" /> : <Icon name="model" />; };
// OpenRouter puts the maker before the name; the logo says it already.
const short = (name: string) => name.replace(/^[^:]+: /, '');
// Above the button, or below it when there is more room, with their right edges in line.
const place = (it: HTMLElement) => {
  const at = it.previousElementSibling?.getBoundingClientRect(); if (!at) { return; }
  const under = innerHeight - at.bottom, above = at.top > 260 || at.top > under;
  Object.assign(it.style, { right: `${innerWidth - at.right}px`, minWidth: `${Math.max(250, at.width)}px`, maxHeight: `${(above ? at.top : under) - 12}px`, top: above ? 'auto' : `${at.bottom + 4}px`, bottom: above ? `${innerHeight - at.top + 4}px` : 'auto' });
};
const move = (e: KeyboardEvent<HTMLElement>) => {
  const all = [...e.currentTarget.querySelectorAll('button')], at = all.findIndex((b) => b.matches(':focus'));
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key];
  if (to !== undefined) { e.preventDefault(); all.at(to % all.length)?.focus(); }
};
/** The model of a new chat or of an agent. */
export function ChooseModel({ all, value, standard, id, onChange }: { all: Array<Choice>; value: string | undefined; standard?: string | undefined; id?: string; onChange: (id: string) => void }) {
  const menu = useId(), now = all.find((m) => m.id === value) ?? all[0];
  if (!now) { return null; }
  return <>
    <button type="button" id={id} className="model-now" aria-label={`Model: ${short(now.name)}`} aria-haspopup="menu" popoverTarget={menu}>{short(now.name)}</button>
    <div id={menu} className="menu model-menu" role="menu" aria-label="Model" popover="auto" onKeyDown={move} onBeforeToggle={(e) => place(e.currentTarget)} onToggle={(e) => { if (e.newState === 'open') { e.currentTarget.querySelector<HTMLElement>('[aria-checked=true]')?.focus(); } }}>
      {all.map((m) => <button type="button" role="menuitemradio" aria-checked={m === now} key={m.id} popoverTarget={menu} popoverTargetAction="hide" onClick={() => onChange(m.id)}><Logo id={m.id} /><span>{short(m.name)}</span>{m.id === standard && <span className="model-default">Default</span>}{m === now && <Icon name="tick" />}</button>)}
    </div></>;
}
