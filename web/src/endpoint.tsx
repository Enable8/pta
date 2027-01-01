import { endpointShape } from '../../server/shapes.ts';
import { send, useApi } from './api.ts';
import { Copy, Failed } from './bits.tsx';
import { useAct } from './edit.tsx';

/** What another app needs to ask this model. At a provider each answer costs, so there the person turns it on first. */
export function InOtherApps({ id, place, here }: { id: string; place: string; here: boolean }) {
  const path = `/runs/${id}/endpoint`,
    { data, error, reload } = useApi(path, endpointShape),
    { busy, error: failed, act } = useAct();
  const turn = (on: boolean) => (
    <div className="buttons">
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={() =>
          void act(async () => {
            await send(path, { on });
            reload();
          })
        }
      >
        {on ? 'Turn on' : 'Turn off'}
      </button>
    </div>
  );
  return (
    <>
      <Failed error={error ?? failed} />
      {data &&
        (data.on ? (
          <>
            <p className="soft">Works with apps that take an OpenAI-compatible address, while PTA is open.</p>
            <dl className="facts is-copied">
              {(
                [
                  ['Address', data.address, data.address],
                  ['Model', data.model, data.model],
                  ['Key', data.key, `${data.key.slice(0, 7)}…`],
                ] as const
              ).map(([name, text, shown]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    <code>{shown}</code>
                    <Copy name={name} text={text} />
                  </dd>
                </div>
              ))}
            </dl>
            {!here && turn(false)}
          </>
        ) : (
          <>
            <p>
              Let other apps ask it? Each answer is made {place} and costs{' '}
              {data.price.prefill || data.price.sample
                ? `$${data.price.prefill} per million tokens read and $${data.price.sample} per million written`
                : 'nothing'}
              .
            </p>
            {turn(true)}
          </>
        ))}
    </>
  );
}
