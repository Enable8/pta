import { useState } from 'react';
import type { ReactNode } from 'react';
import { changesShape, versionsShape } from '../../server/shapes.ts';
import type { Changes, Version } from '../../server/shapes.ts';
import { useApi } from './api.ts';
import { Back, Failed, Fold, cell, count } from './bits.tsx';
import { Icon } from './icons.tsx';

export const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Every version of a dataset, and what each one changed. */
export function History({ dataset, onBack }: { dataset: string; onBack: () => void }) {
  const [open, show] = useState<string | null>(null),
    { data, error } = useApi(`/datasets/${dataset}/versions`, versionsShape, 4000),
    version = data?.find((v) => v.id === open);
  if (version) {
    return <Changed key={version.id} dataset={dataset} version={version} onBack={() => show(null)} />;
  }
  return (
    <div className="pane-in">
      <Back to={dataset} onClick={onBack} />
      <header className="title">
        <h2>History</h2>
      </header>
      <Failed error={error} />
      <div className="rows">
        {data?.map((v) => (
          <button type="button" className="row" key={v.id} onClick={() => show(v.id)}>
            <span className="row-main">
              <b>{v.what}</b>
              <span className="soft">Version {v.number}</span>
            </span>
            <span className="row-end">{when(v.at)}</span>
            <Icon name="right" />
          </button>
        ))}
      </div>
    </div>
  );
}

function Changed({ dataset, version, onBack }: { dataset: string; version: Version; onBack: () => void }) {
  const { data, error } = useApi(`/datasets/${dataset}/versions/${version.id}`, changesShape);
  return (
    <div className="pane-in">
      <Back to="History" onClick={onBack} />
      <header className="title">
        <h2>{version.what}</h2>
        <p>
          Version {version.number}, {when(version.at)}
        </p>
      </header>
      <Failed error={error} />
      {data?.kind === 'table' && <RowChanges {...data} />}
      {data?.kind === 'harbor' &&
        (data.files.length === 0 ? (
          <p className="soft">No task changed.</p>
        ) : (
          <div className="folds">
            {data.files.map((f) => (
              <Fold key={f.path} name={f.path.replace(/^tasks\//, '')} open={data.files.length === 1}>
                <Patch text={f.patch} />
              </Fold>
            ))}
          </div>
        ))}
    </div>
  );
}
const Part = ({ name, total, first, children }: { name: string; total: number; first: number; children: ReactNode }) =>
  total > 0 ? (
    <section>
      <h3>
        {count(total, 'row')} {name}
      </h3>
      <div className="tests">{children}</div>
      {total > first && <p className="soft">These are the first {first}.</p>}
    </section>
  ) : null;
function RowChanges({ added, changed, removed }: Extract<Changes, { kind: 'table' }>) {
  if (!added.total && !changed.total && !removed.total) {
    return <p className="soft">No row changed.</p>;
  }
  const whole = (which: 'was' | 'is') =>
    (which === 'is' ? added : removed).first.map(({ id, sources, ...row }) => (
      <article className="card case" key={id}>
        <header>
          <b>Row {id.slice(1)}</b>
          <span className="soft">{sources.join(', ')}</span>
        </header>
        {Object.entries(row).map(([column, value]) => (
          <section key={column}>
            <h3>{column}</h3>
            <div className={`value ${which}`}>{cell(value)}</div>
          </section>
        ))}
      </article>
    ));
  return (
    <>
      <Part name="changed" total={changed.total} first={changed.first.length}>
        <div className="table is-changes">
          <table>
            <thead>
              <tr>
                <th>Row</th>
                <th>Column</th>
                <th>Before</th>
                <th>After</th>
              </tr>
            </thead>
            <tbody>
              {changed.first.flatMap((r) =>
                r.columns.map((c, n) => (
                  <tr key={`${r.id} ${c.column}`}>
                    <td className="soft">{n === 0 && r.id.slice(1)}</td>
                    <td className="soft">{c.column}</td>
                    <td>{c.before !== null && <span className="was">{cell(c.before)}</span>}</td>
                    <td>{c.after !== null && <span className="is">{cell(c.after)}</span>}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </Part>
      <Part name="added" total={added.total} first={added.first.length}>
        {whole('is')}
      </Part>
      <Part name="removed" total={removed.total} first={removed.first.length}>
        {whole('was')}
      </Part>
    </>
  );
}
export const Patch = ({ text }: { text: string }) => (
  <pre className="patch">
    {text
      ? text.split('\n').map((line, n) => (
          <span key={n} className={line.startsWith('+') ? 'is' : line.startsWith('-') ? 'was' : ''}>
            {line.startsWith('@@') ? '…' : line || ' '}
          </span>
        ))
      : 'Not a text file.'}
  </pre>
);
