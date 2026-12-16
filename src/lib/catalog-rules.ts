/** Body zones a service works on. Two services of one customer may run together only on different zones. */
export const ZONES = ["hair", "face", "hands", "feet", "body"] as const;
export type Zone = (typeof ZONES)[number];

export const NAME_MAX = 60;

/** A name as it is stored: trimmed, inner spaces collapsed; null when empty or longer than NAME_MAX. */
export function cleanName(raw: string): string | null {
  const name = raw.replace(/\s+/g, " ").trim();
  return name.length >= 1 && name.length <= NAME_MAX ? name : null;
}
