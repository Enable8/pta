import { useState } from 'react';
import { messageOf, openModelsShape } from '../../server/shapes.ts';
import type { OpenModel, OpenModels } from '../../server/shapes.ts';
import { send, useApi } from './api.ts';
import { Failed, count } from './bits.tsx';
import { Deletable } from './deletable.tsx';
import { Icon } from './icons.tsx';

const nameOf = (id: string) => id.split('/')[1], gb = (n: number) => `${n.toFixed(1).replace('.0', '')} GB`;
/** What fits on the graphics chip of this Mac. */
function Fits({ it, chip }: { it: OpenModel; chip: NonNullable<OpenModels['chip']> }) {
  const runs = it.run <= chip.gb, trains = it.train <= chip.gb;
  return <span className={runs ? 'status' : 'status is-failed'}><Icon name={runs ? 'tick' : 'cross'} size={14} />{!runs ? 'Too large for the GPU' : trains ? 'Fits on the GPU' : 'Fits, too large to train'}</span>;
}
function Row({ it, chip, blocked, reload }: { it: OpenModel; chip: OpenModels['chip']; /** Something else downloads. */ blocked: boolean; reload: () => void }) {
  const [busy, wait] = useState(false), [error, fail] = useState<string | null>(null), id = nameOf(it.id);
  const act = async (what: string) => { wait(true); fail(null); try { await send(`/local-models/${id}/${what}`, {}); } catch (error_) { fail(messageOf(error_)); } finally { wait(false); reload(); } };
  const button = (what: string, name: string, off = false) => <button type="button" className="btn" aria-label={`${name} ${it.name}`} disabled={busy || off} onClick={() => void act(what)}>{busy && what === 'load' ? 'Loading' : name}</button>;
  // A download that was stopped goes on where it was. A few small files are not worth a word.
  const part = it.state === 'absent' && it.came >= 0.05;
  const where = it.state === 'downloading' ? `Downloading, ${gb(it.came)} of ${gb(it.gb)}` : it.state === 'training' ? 'Training now' : it.loaded !== null ? `On the GPU now, ${gb(it.loaded)}` : it.state === 'here' ? `Downloaded, ${gb(it.gb)}` : part ? `Stopped at ${gb(it.came)} of ${gb(it.gb)}` : `Not downloaded, ${gb(it.gb)}`;
  const row = (
    <div className="row local-model"><span className="tile"><Icon name="model" /></span>
      <span className="row-main"><b>{it.name}</b><span className="soft">{where}</span><span className="soft">Needs {gb(it.run)} to answer, {gb(it.train)} to train</span>
        {it.state === 'downloading' && <span className="bar" role="progressbar" aria-label={`Download of ${it.name}`} aria-valuenow={Math.round((it.came / it.gb) * 100)}><i style={{ width: `${(it.came / it.gb) * 100}%` }} /></span>}
        <Failed error={error ?? it.error} /></span>
      {chip && <Fits it={it} chip={chip} />}
      {it.state === 'absent' ? button('download', part ? 'Resume' : 'Download', blocked) : it.state === 'downloading' ? button('stop', 'Stop') : it.loaded !== null ? button('unload', 'Unload') : button('load', 'Load', it.state === 'training' || (chip !== null && it.run > chip.gb))}
    </div>
  );
  if (it.state !== 'here' && !part) { return row; }
  return <Deletable name={it.name} path={`/local-models/${id}`} question={`Delete the download? It frees ${gb(it.came)}.${it.children ? ` ${count(it.children, 'model')} trained from it ${it.children === 1 ? 'needs' : 'need'} it, and will download it again when asked.` : ''}`} onDeleted={reload}>{row}</Deletable>;
}
export function LocalModels() {
  const { data, error, reload } = useApi('/local-models', openModelsShape, 1500);
  return (
    <div className="plain"><div className="plain-in">
      <header className="title"><h1>Local Models</h1>{data && !data.missing && <p>{data.chip ? `${data.chip.name}. Its GPU can use ${data.chip.gb.toFixed(0)} GB.` : 'Asking the GPU how much it can use.'} {data.free.toFixed(0)} GB free on the disk.</p>}</header>
      <Failed error={error ?? data?.missing ?? null} />
      {data && !data.missing && <div className="rows">{data.models.map((it) => <Row key={it.id} it={it} chip={data.chip} blocked={data.models.some((m) => m.state === 'downloading')} reload={reload} />)}</div>}
    </div></div>
  );
}
