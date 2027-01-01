import { stringIn } from '../../server/shapes.ts';
import type { Block, Item } from '../../server/shapes.ts';

type Call = Extract<Block, { type: 'call' }>;
export const SYSTEMS: Record<string, string> = {
  gmail: 'Gmail',
  outlook: 'Outlook',
  slack: 'Slack',
  salesforce: 'Salesforce',
  zendesk: 'Zendesk',
  sap: 'SAP',
  workday: 'Workday',
  github: 'GitHub',
  confluence: 'Confluence',
  notion: 'Notion',
  linear: 'Linear',
  servicenow: 'ServiceNow',
};
const HUBS: Record<string, string> = { huggingface: 'Hugging Face', harbor: 'Harbor Hub', kaggle: 'Kaggle' };
/** What a place outside is called, by the id it has in the source of a row and in the name of its logo. */
export const PLACES: Record<string, string> = { ...SYSTEMS, ...HUBS, web: 'The web' };
/** Logos drawn in black, which have to turn light in the dark. */
export const DARK = new Set(['github', 'zendesk', 'workday', 'notion']);
const WRITES = new Set(['create_dataset', 'commit_dataset', 'import_file', 'import_dataset', 'split_rows']),
  TESTS = new Set(['shell', 'check_task', 'score_models', 'profile_dataset', 'ask_trained_model']);

/** A system or place outside, or a dataset here. */
export interface Thing {
  name: string;
  dataset: boolean;
}
export type Kind = 'read' | 'write' | 'test';
const scriptOf = ({ name, args }: Call) => (name === 'codemode' ? (stringIn(args, 'code') ?? '') : '');
export function kindOf(call: Call): Kind {
  const script = scriptOf(call);
  return WRITES.has(call.name)
    ? 'write'
    : TESTS.has(call.name) || (script && !script.includes('mcp__'))
      ? 'test'
      : 'read';
}
/** What a call works with, read from what the agent asked for. A script names the tools it uses. */
export function touchedBy(call: Call): Array<Thing> {
  const { name, args } = call,
    hub = stringIn(args, 'hub'),
    dataset = stringIn(args, name === 'create_dataset' ? 'name' : 'dataset');
  const servers = [...`${name} ${scriptOf(call)}`.matchAll(/\bmcp__(.+?)__/g)].flatMap((m) =>
    m[1] === 'training' ? [] : [m[1]],
  );
  const places = [
    ...servers.map((s) => SYSTEMS[s] ?? s),
    ...(name === 'web_search' ? ['The web'] : []),
    ...(hub ? [HUBS[hub] ?? hub] : []),
  ];
  return [
    ...[...new Set(places)].map((it) => ({ name: it, dataset: false })),
    ...(dataset ? [{ name: dataset, dataset: true }] : []),
  ];
}
/** Everything a conversation worked with, each named once. A call that failed reached nothing. */
export function touchedIn(items: Array<Item>): Array<Thing> {
  const failed = new Set(items.flatMap((i) => (i.type === 'result' && i.failed ? [i.call] : [])));
  const all = items
    .flatMap((i) => (i.type === 'assistant' ? i.blocks : []))
    .flatMap((b) => (b.type === 'call' && !failed.has(b.id) ? touchedBy(b) : []));
  return [...new Map(all.map((t) => [t.name, t])).values()];
}
