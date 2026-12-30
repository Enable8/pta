/** A wallpaper that runs: it follows what is typed, until it is stopped. */
export type Scene = { typed: (text: string) => void; stop: () => void };
