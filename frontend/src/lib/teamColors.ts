const COLORS: Record<string, string> = {
  // Active franchises
  'chennai super kings':         '#FDB913',   // Canary Yellow
  'delhi capitals':              '#0078BC',   // Royal Blue
  'delhi daredevils':            '#0078BC',   // same franchise
  'gujarat titans':              '#C8A83A',   // Pale Gold
  'kolkata knight riders':       '#6A2A9F',   // Regal Purple
  'lucknow super giants':        '#5BC4F5',   // Light Blue
  'mumbai indians':              '#005DA0',   // Ocean Blue
  'punjab kings':                '#AAAAAA',   // Silver
  'kings xi punjab':             '#AAAAAA',   // same franchise
  'rajasthan royals':            '#E91E8C',   // Fuchsia Pink
  'royal challengers bangalore': '#CC0000',   // Scarlet Red
  'royal challengers bengaluru': '#CC0000',   // same franchise
  'sunrisers hyderabad':         '#FF7A00',   // Sunburst Orange
  // Defunct franchises
  'deccan chargers':             '#C8B882',   // Sand
  'gujarat lions':               '#E8761E',   // Autumn Orange
  'kochi tuskers kerala':        '#5B2D8E',   // Deep Purple
  'pune warriors india':         '#1B9E3E',   // Green
  'rising pune supergiant':      '#8B4BC8',   // Purple
  'rising pune supergiants':     '#8B4BC8',
}

export function teamColor(name: string, fallback = '#ff6b35'): string {
  return COLORS[name.toLowerCase().trim()] ?? fallback
}
