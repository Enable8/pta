import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, folders, listOf, readMarkdown } from './files.ts';
import type { Skill } from './shapes.ts';

export interface Role { id: string; name: string; description: string; model: string; models: Array<string>; tools: Array<string>; skills: Array<string>; prompt: string }

/** One markdown file per agent. Adding a file adds an agent. */
export const roles: ReadonlyArray<Role> = readdirSync(join(ROOT, 'agents')).filter((f) => f.endsWith('.md')).sort().map((f) => {
  const { meta, body } = readMarkdown(join(ROOT, 'agents', f));
  return { id: f.slice(0, -3), name: meta['name'], description: meta['description'], model: meta['model'], models: listOf(meta['models']), tools: listOf(meta['tools']), skills: listOf(meta['skills']), prompt: body };
});
const lead = roles.find((r) => r.id === 'lead');
if (!lead) { throw new Error('agents/lead.md is missing.'); }
export const LEAD: Role = lead;
export const team = roles.filter((r) => r !== LEAD);

export const skills: ReadonlyArray<Skill> = folders(join(ROOT, 'skills')).map((id) => {
  const { meta, body } = readMarkdown(join(ROOT, 'skills', id, 'SKILL.md'));
  return { id, name: meta['name'], description: meta['description'], body, agents: roles.flatMap((r) => (r.skills.includes(id) ? [r.name] : [])) };
});
for (const role of roles) {
  const unknown = role.skills.find((id) => !skills.some((s) => s.id === id));
  if (unknown !== undefined) { throw new Error(`agents/${role.id}.md names the skill "${unknown}", which does not exist.`); }
}

export function instructions(role: Role): string {
  const parts = [role.prompt];
  const own = skills.filter((s) => role.skills.includes(s.id));
  if (own.length) { parts.push(`# Skills\n\nRead a skill with read_skill before you start work it covers.\n\n${own.map((s) => `- ${s.id}: ${s.description}`).join('\n')}`); }
  if (role === LEAD) { parts.push(`# Your team\n\n${team.map((r) => `- ${r.id}: ${r.description}`).join('\n')}`); }
  return parts.join('\n\n');
}
