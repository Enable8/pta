/** What the person said about the rows of a table while they went through it beside a chat. */
export interface Marks { /** The rows they looked at. */ seen: ReadonlyArray<string>; /** The rows that are not right, each with what is wrong, which may be nothing. */ wrong: Readonly<Record<string, string>> }
export const NO_MARKS: Marks = { seen: [], wrong: {} };

/** How the message about a dataset begins, so that a newer one can take its place in the box. */
export const startOf = (dataset: string) => `In \`${dataset}\` I looked at`;
/** The marks as a message to the lead. Rows are named by id, because that is how the agents find them. */
export function tellOf(dataset: string, total: number, { seen, wrong }: Marks): string {
  const ids = Object.keys(wrong).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), fit = seen.filter((id) => !(id in wrong)).length;
  const start = `${startOf(dataset)} ${seen.length} of ${total} ${total === 1 ? 'row' : 'rows'}.`;
  if (!ids.length) { return `${start} I found nothing wrong.`; }
  return `${start} Not right: ${ids.map((id) => (wrong[id].trim() ? `${id} (${wrong[id].trim()})` : id)).join(', ')}.${fit === 0 ? '' : fit === 1 ? ' The other one fits.' : ` The other ${fit} fit.`}`;
}
