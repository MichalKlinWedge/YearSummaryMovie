/** Same listy wartości, bez reszty rdzenia: drizzle-kit czyta schemat bazy po swojemu i nie zna importów JSON. */
export const TRAVEL_MODES = ['flight', 'car', 'train', 'bus', 'ferry', 'bike', 'walk'] as const;
export const THEMES = ['atlas', 'noc', 'ocean', 'retro'] as const;
export const TRIP_KINDS = ['gory', 'morze', 'miasto', 'natura', 'rodzina', 'znajomi', 'zima', 'inne'] as const;
export const FACT_SOURCES = ['exif', 'gpx', 'ep', 'user', 'computed', 'ai_vision', 'weather', 'ai'] as const;
