import { useState } from 'react';
import { chatShape, choicesShape, runsShape } from '../../server/shapes.ts';
import { api, useApi } from './api.ts';
import { Failed, count, day } from './bits.tsx';
import { Composer } from './chat.tsx';
import { Icon } from './icons.tsx';
import { go } from './main.tsx';

const EXAMPLES = ['Read a customer message and say what it is about', 'Tell whether a GitHub commit is malicious', 'A cooking expert that has creative recipe ideas'];
export function NewChat() {
  const [model, choose] = useState<string>(), { data: choices } = useApi('/choices', choicesShape);
  const [text, set] = useState(''), own = text.trim() !== '' && !EXAMPLES.includes(text);
  return (
    <div className="home"><div className="home-in">
      <h1>What should a model do for you?</h1>
      <p className="home-lead">The agents build a dataset from your company’s records with you, and train a model of your own on it.</p>
      <Composer big hint="Describe the job in your own words" text={text} setText={set} onSend={async (t) => { const chat = await api('/chats', chatShape, { text: t, model }); go(`/chats/${chat.id}`); }}>
        {choices && <label className="choose"><select aria-label="Model" value={model ?? choices[0].id} onChange={(e) => choose(e.target.value)}>{choices.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select><Icon name="down" size={12} /></label>}
      </Composer>
      <p className={own ? 'examples-name is-off' : 'examples-name'}>Or put in an example</p>
      <ul className={own ? 'examples is-off' : 'examples'}>{EXAMPLES.map((x) => <li key={x}><button type="button" disabled={own} onClick={() => { set(x); document.querySelector('textarea')?.focus(); }}>{x}<Icon name="fill" /></button></li>)}</ul>
    </div></div>
  );
}
export function Models() {
  const { data, error } = useApi('/models', runsShape, 30_000);
  return (
    <div className="plain"><div className="plain-in"><header className="title"><h1>Models</h1></header><Failed error={error} />
      {data?.length === 0 && <p className="soft">No trained models yet.</p>}
      <div className="rows">{data?.map((m) => <div className="row" key={m.id}><span className="tile"><Icon name="model" /></span><span className="row-main"><b>{m.id}</b><span className="soft">{m.base_model}, trained on {count(m.examples, 'example')} from {m.dataset}</span></span><span className="row-end">{m.finished && day(m.finished)}</span></div>)}</div>
    </div></div>
  );
}
