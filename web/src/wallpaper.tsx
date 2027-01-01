import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { Sheet } from './edit.tsx';
import { Icon } from './icons.tsx';
import { PILLS, headline } from './scenery/headline.js';
import { liftOff } from './scenery/lift-off.js';
import { localLine } from './scenery/local-line.js';
import type { Scene } from './scenery/scenes.d.ts';
import './scenery/scenery.css';
import liftOffSmall from './scenery/lift-off.webp';
import nightSmall from './scenery/night.webp';
import localLineSmall from './scenery/local-line.webp';

type Wallpaper = {
  name: string;
  small: string;
  look: string;
  hot: string;
  ink: string;
  about: string;
  scene: (root: HTMLElement) => Scene;
};
const FLIGHT = 'The robot fuels a rocket with your examples and tries three flights';
/** The first one is what a new person sees. */
const WALLPAPERS: Record<string, Wallpaper> = {
  'lift-off': {
    name: 'Lift-off',
    small: liftOffSmall,
    look: '',
    hot: '#c8430a',
    ink: '#112f49',
    about: `${FLIGHT}, until it clears the ring.`,
    scene: liftOff,
  },
  night: {
    name: 'Lift-off at night',
    small: nightSmall,
    look: 'night',
    hot: '#ffb04d',
    ink: '#fff8ea',
    about: `${FLIGHT}, until it lands on the moon.`,
    scene: liftOff,
  },
  'local-line': {
    name: 'The Local Line',
    small: localLineSmall,
    look: 'line',
    hot: '#c84f05',
    ink: '#173859',
    about: 'A small orange train, yours, is faster than the long grey one, the big model.',
    scene: localLine,
  },
};
const KEPT = 'wallpaper',
  NONE = 'none',
  chosen = () => {
    const id = localStorage.getItem(KEPT);
    return id !== null && (id === NONE || id in WALLPAPERS) ? id : 'lift-off';
  };
const useChosen = () =>
  useSyncExternalStore((changed) => {
    addEventListener(KEPT, changed);
    return () => removeEventListener(KEPT, changed);
  }, chosen);
/** Undefined: the plain first page. */
export const useWallpaper = (): Wallpaper | undefined => WALLPAPERS[useChosen()];

const APPS = [
  ['gmail', 'Gmail'],
  ['slack', 'Slack'],
  ['zendesk', 'Zendesk'],
  ['notion', 'Notion'],
  ['github', 'GitHub'],
] as const;
/** The first page with a wallpaper. The field is the child. */
export function World({
  it,
  text,
  setText,
  children,
}: {
  it: Wallpaper;
  text: string;
  setText: (text: string) => void;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null),
    running = useRef<Array<Scene>>([]),
    job = text.trim();
  useEffect(() => {
    const at = root.current;
    if (!at) {
      return;
    }
    const scenes = [headline(at), it.scene(at)];
    running.current = scenes;
    return () => {
      for (const s of scenes) {
        s.stop();
      }
    };
  }, [it]);
  useEffect(() => {
    for (const s of running.current) {
      s.typed(job);
    }
  }, [it, job]);
  return (
    <div className={`world ${it.look}`} data-hot={it.hot} data-ink={it.ink} ref={root}>
      <section className="intro">
        <h1 className="says" aria-label="A model that does the job you need">
          <canvas aria-hidden="true" />
        </h1>
        {children}
        <div className="picks">
          {PILLS.map(([name, says]) => (
            <button
              key={name}
              type="button"
              aria-pressed={job === says}
              onClick={() => {
                setText(says);
                root.current?.querySelector('textarea')?.focus();
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="apps">
          Connects to
          {APPS.map(([id, name]) => (
            <span key={id}>
              <img alt="" src={`/logos/${id}.svg`} />
              {name}
            </span>
          ))}
        </div>
      </section>
      <div className="scenery" aria-hidden="true" />
      <canvas role="img" aria-label={it.about} />
    </div>
  );
}

/** A panel. The first page behind it changes with the choice. */
export function Settings({ onClose }: { onClose: () => void }) {
  const now = useChosen();
  return (
    <Sheet name="Settings" onClose={onClose}>
      <div className="settings">
        <section className="part">
          <h2 id="wallpaper">Wallpaper</h2>
          <div className="wallpapers" role="radiogroup" aria-labelledby="wallpaper">
            {[
              ...Object.entries(WALLPAPERS).map(([id, { name, small }]) => ({ id, name, small })),
              { id: NONE, name: 'None', small: null },
            ].map(({ id, name, small }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={now === id}
                onClick={() => {
                  localStorage.setItem(KEPT, id);
                  dispatchEvent(new Event(KEPT));
                }}
              >
                {small === null ? <i /> : <img src={small} alt="" />}
                <span>
                  {name}
                  {now === id && <Icon name="tick" />}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </Sheet>
  );
}
