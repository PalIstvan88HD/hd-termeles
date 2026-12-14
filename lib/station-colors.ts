export const stationColors: Record<string, { color: string; background: string; label: string }> = {
  Műszakvezető: { color: '#a13562', background: '#fce8f0', label: 'Műszakvezető' },
  Ferry: { color: '#2466a6', background: '#eaf3fc', label: 'Ferry' },
  Orex: { color: '#8653a1', background: '#f3ecf8', label: 'Orex' },
  RisingSun: { color: '#187e84', background: '#e5f5f4', label: 'RisingSun' },
  Raktár: { color: '#b26522', background: '#fff0e0', label: 'Raktáros' },
  Karbantartás: { color: '#586777', background: '#edf1f5', label: 'Karbantartó' },
  Utómunka: { color: '#7e7130', background: '#f5f1df', label: 'Utómunkás' },
};
export const stationColor = (area: string) =>
  stationColors[area] ?? { color: '#596879', background: '#eef2f6', label: area };
