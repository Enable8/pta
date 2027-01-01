import { fieldIn, isObject, stringIn } from '../../server/shapes.ts';
import type { JsonObject, JsonValue } from '../../server/shapes.ts';
import { cell } from './bits.tsx';

const WORDS: Record<string, string> = {
  string: 'Text',
  number: 'Number',
  integer: 'Whole number',
  boolean: 'Yes or no',
  object: 'Object',
  array: 'List',
};
/** A schema can hold itself, so it is not followed forever. */
const DEEPEST = 4;
const isList = (value: JsonValue | undefined): value is ReadonlyArray<JsonValue> => Array.isArray(value);
const listIn = (value: JsonValue | undefined, name: string): ReadonlyArray<JsonValue> => {
  const it = fieldIn(value, name);
  return isList(it) ? it : [];
};
/** What `$ref` points to, with what is said beside it. */
function followed(it: JsonValue | undefined, root: JsonValue): JsonValue | undefined {
  const ref = stringIn(it, '$ref');
  if (!ref?.startsWith('#/') || !isObject(it)) {
    return it;
  }
  const there = ref.slice(2).split('/').reduce<JsonValue | undefined>(fieldIn, root),
    { $ref: _, ...beside } = it;
  return isObject(there) ? { ...there, ...beside } : beside;
}
/** The forms a value can have, without null. */
function formsOf(value: JsonValue | undefined, root: JsonValue): Array<JsonObject> {
  const it = followed(value, root),
    forms = [...listIn(it, 'anyOf'), ...listIn(it, 'oneOf')].flatMap((f) => {
      const form = followed(f, root);
      return isObject(form) && form['type'] !== 'null' ? [form] : [];
    });
  return forms.length ? forms : isObject(it) ? [it] : [];
}
function typeOf(value: JsonValue | undefined, root: JsonValue, depth = 0): string {
  const names = formsOf(value, root).map((it) => {
    if (it['const'] !== undefined) {
      return cell(it['const']);
    }
    const picks = listIn(it, 'enum').filter((v) => v !== null),
      types = (isList(it['type']) ? it['type'] : [it['type']]).filter((t) => t !== 'null');
    if (picks.length) {
      return picks.map(cell).join(', ');
    }
    if (types[0] === 'array' && depth < DEEPEST && isObject(it['items'])) {
      return `List of: ${typeOf(it['items'], root, depth + 1)}`;
    }
    return types.map((t) => (typeof t === 'string' ? (WORDS[t] ?? t) : 'Anything')).join(' or ');
  });
  return [...new Set(names)].join(' or ') || 'Anything';
}
/** The objects inside a value whose fields are named, also those in a list. */
const insideOf = (value: JsonValue | undefined, root: JsonValue): Array<JsonObject> =>
  formsOf(value, root).flatMap((it) =>
    isObject(it['properties'])
      ? [it]
      : it['type'] === 'array'
        ? formsOf(it['items'], root).filter((f) => isObject(f['properties']))
        : [],
  );

/** What a tool takes, from its JSON Schema. */
export function Params({ schema, root = schema, depth = 0 }: { schema: JsonValue; root?: JsonValue; depth?: number }) {
  const fields = fieldIn(followed(schema, root), 'properties'),
    all = isObject(fields) ? Object.entries(fields) : [],
    needed = listIn(followed(schema, root), 'required');
  if (!all.length) {
    return <p className="soft">It takes no parameters.</p>;
  }
  return (
    <ul className="takes">
      {all.map(([name, value]) => {
        const it = followed(value, root),
          says = stringIn(it, 'description');
        return (
          <li key={name}>
            <div>
              <code>{name}</code>{' '}
              <span className="soft">
                {typeOf(it, root)}
                {!needed.includes(name) && ' · Optional'}
              </span>
            </div>
            {says && <p className="soft">{says}</p>}
            {depth < DEEPEST &&
              insideOf(it, root).map((inner, n) => <Params key={n} schema={inner} root={root} depth={depth + 1} />)}
          </li>
        );
      })}
    </ul>
  );
}
