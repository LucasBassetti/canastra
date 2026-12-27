/** Names bots get, drawn for each game. */
export const BOT_NAMES = ["Nete", "Maria", "Ramon", "Marcia", "Stela", "Marcos", "Izaura"] as const;

const normalize = (name: string) => name.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/** Same name the way people read it: case and accents don't matter ("Márcia" is "marcia"). */
export const sameName = (a: string, b: string) => normalize(a) === normalize(b);

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/**
 * A name for each bot seat (null for people's seats): drawn at random, never the name of a
 * person at the table, never the same for two bots.
 */
export function drawBotNames(
  seats: ReadonlyArray<{ isBot: boolean; name: string | null }>,
  random: () => number = Math.random,
): Array<string | null> {
  const people = seats.flatMap((s) => (!s.isBot && s.name ? [s.name] : []));
  const pool = shuffled(
    BOT_NAMES.filter((n) => !people.some((p) => sameName(p, n))),
    random,
  );
  let next = 0;
  return seats.map((s) => (s.isBot ? (pool[next++] ?? null) : null));
}

/**
 * A person took a bot's seat mid-game: that seat no longer has a bot name, and another bot that
 * shares the person's name gets a free one.
 */
export function namesAfterJoin(
  names: ReadonlyArray<string | null>,
  seat: number,
  personName: string,
  random: () => number = Math.random,
): Array<string | null> {
  const out = names.map((n, i) => (i === seat ? null : n));
  const clash = out.findIndex((n) => n !== null && sameName(n, personName));
  if (clash === -1) return out;
  const taken = [...out.filter((n): n is string => n !== null), personName];
  const free = shuffled(
    BOT_NAMES.filter((n) => !taken.some((t) => sameName(t, n))),
    random,
  );
  out[clash] = free[0] ?? null;
  return out;
}
