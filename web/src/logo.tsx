import { Icon, Mark } from './icons.tsx';

/** A part of the id of a model, and the logo of who made it. */
const MAKERS = [
  ['claude', 'claude'],
  ['gpt', 'openai'],
  ['glm', 'zai'],
  ['qwen', 'qwen'],
  ['gemma', 'google'],
  ['gemini', 'gemini'],
  ['stral', 'mistral'],
  ['granite', 'ibm'],
  ...['baseten', 'cloudflare', 'liquid', 'microsoft', 'morph', 'nvidia', 'perplexity', 'typesafe', 'upstage'].map(
    (maker) => [`/${maker}/`, maker] as const,
  ),
] as const;
/** Black ones, which turn white in the dark. */
const INK = new Set(['openai', 'zai', 'ibm', 'baseten', 'liquid', 'typesafe']);
/** The id of a model that was trained here starts with where. It gets our own sign, whatever it was trained from. */
const OWN = /^(mac|prime|fireworks|together|tinker)\//;
const logoOf = (id: string) => {
  const logo = OWN.test(id) ? undefined : MAKERS.find(([part]) => id.toLowerCase().includes(part))?.[1];
  return logo && { src: `/logos/${logo}.svg`, className: INK.has(logo) ? 'dark-ink' : undefined };
};
const Sign = ({ id }: { id: string }) => (OWN.test(id) ? <Mark size={16} /> : <Icon name="model" />);

export const Logo = ({ id }: { id: string }) => {
  const logo = logoOf(id);
  return logo ? <img {...logo} alt="" /> : <Sign id={id} />;
};
/** The same inside a drawing, with its middle at a point. */
export const LogoAt = ({ id, x, y }: { id: string; x: number; y: number }) => {
  const logo = logoOf(id);
  return (
    <g transform={`translate(${x - 8} ${y - 8})`}>
      {logo ? <image href={logo.src} className={logo.className} width="16" height="16" /> : <Sign id={id} />}
    </g>
  );
};
