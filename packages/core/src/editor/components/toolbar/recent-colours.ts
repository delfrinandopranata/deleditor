export const RECENT_COLOURS_LIMIT = 6;

const STORAGE_KEY = 'deleditor:recent-colours';

const HEX_COLOUR = /^#[0-9A-F]{6}$/;

/** Newest first, unique case-insensitively, capped at `RECENT_COLOURS_LIMIT`. */
export const addRecentColour = (colours: string[], colour: string): string[] => {
  const next = colour.toUpperCase();

  return [next, ...colours.filter((existing) => existing !== next)].slice(0, RECENT_COLOURS_LIMIT);
};

export const readRecentColours = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');

    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === 'string' && HEX_COLOUR.test(value)).slice(0, RECENT_COLOURS_LIMIT)
      : [];
  } catch {
    return [];
  }
};

export const writeRecentColours = (colours: string[]): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(colours));
  } catch {
    // Quota or privacy mode: the list for this session lives in state, so the row still works.
  }
};
