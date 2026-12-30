# For whoever works on this

This replaces a project of about 250,000 lines, more than half of it tests and sample data, that its owner found too big to work with. Keep it small.

- Add a rule, screen or setting only when the owner asks for it. Cut before adding.
- The harness is Pi Durable. Agents and skills are markdown files in `agents/` and `skills/`; prefer a change there to code.
- The interface is light, with few words. Connectors look like the directory of Claude: logo, name, one line, and a button that adds or removes the system for the agents. Models shows only models trained here.
- A project goes: goal (decision model or LLM), benchmark with existing models measured on it, dataset, training, try it.
- Rows and tasks come from records in the connected systems or public data on the web, and name them. Made-up data is a last resort.
- Show price and success of a model side by side, without a verdict. The owner decides.
- Nothing that costs money starts without a yes in the chat.
- Start every new feature in a new git worktree, on its own branch.
- Run `npm run check` before you call something done.
