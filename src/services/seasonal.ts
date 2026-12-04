export type SeasonalEvent = {
  id: string;
  name: string;
  theme: string;
  start: string;
  end: string;
  region?: string[];
  icon: string;
  /** Deux teintes discrètes utilisées par la texture et la bannière. */
  tintA: string;
  tintB: string;
};

export type SeasonalPrefs = {
  enabled: boolean;
  regionMode: 'regional' | 'international' | 'manual';
  country: string;
  region: string;
  immersive: boolean;
  logo: boolean;
  animations: boolean;
  religious: boolean;
  selected: string[];
  /** Choix manuel : 'auto' suit le calendrier, les autres forcent un habillage. */
  holiday: 'auto' | 'standard' | 'christmas' | 'newyear';
};

export const SEASONAL_PREFS_KEY = 'sf_seasonal_prefs_v1';

export const DEFAULT_SEASONAL_PREFS: SeasonalPrefs = {
  enabled: true,
  regionMode: 'regional',
  country: '',
  region: '',
  immersive: false,
  logo: false,
  animations: true,
  religious: true,
  selected: [],
  holiday: 'auto',
};

export function loadSeasonalPrefs(): SeasonalPrefs {
  try {
    return { ...DEFAULT_SEASONAL_PREFS, ...JSON.parse(localStorage.getItem(SEASONAL_PREFS_KEY) || '{}') };
  } catch {
    return DEFAULT_SEASONAL_PREFS;
  }
}

export function saveSeasonalPrefs(p: SeasonalPrefs): void {
  localStorage.setItem(SEASONAL_PREFS_KEY, JSON.stringify(p));
  window.dispatchEvent(new Event('sf_seasonal_prefs_changed'));
}

/** Habillages proposés à la main dans les réglages. */
export const MANUAL_SEASONS: { id: SeasonalPrefs['holiday']; label: string; hint: string }[] = [
  { id: 'standard', label: 'Standard', hint: 'Interface neutre, sans décoration' },
  { id: 'auto', label: 'Automatique', hint: "Suit la date et les fêtes de ta région" },
  { id: 'christmas', label: 'Noël', hint: 'Sapin discret et teintes rouge profond' },
  { id: 'newyear', label: 'Nouvel An', hint: 'Éclats dorés et nuit bleue' },
];

function easterDate(y: number): Date {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}

const TINTS: Record<string, [string, string]> = {
  christmas: ['#9f1d2c', '#1d6b45'],
  newyear: ['#c8a44a', '#3f5bd6'],
  valentine: ['#c02a5c', '#7d1740'],
  easter: ['#c07fa8', '#5f9a72'],
  ramadan: ['#a98a3c', '#14655f'],
  eid: ['#a98a3c', '#14655f'],
  tabaski: ['#a98a3c', '#14655f'],
  diwali: ['#c96512', '#a11f3f'],
  halloween: ['#b45309', '#5b21b6'],
};

const tint = (theme: string): [string, string] => TINTS[theme] || ['#d4af37', '#2f6bff'];

const fixed = (
  id: string,
  name: string,
  theme: string,
  month: number,
  day: number,
  span: number,
  icon: string,
  regions?: string[]
): SeasonalEvent => {
  const [tintA, tintB] = tint(theme);
  return { id, name, theme, start: `${month}-${day}`, end: `${month}-${day + span}`, icon, region: regions, tintA, tintB };
};

function countryCode(prefs: SeasonalPrefs): string {
  return (prefs.country || Intl.DateTimeFormat().resolvedOptions().locale.split('-')[1] || '').toUpperCase();
}

function manualEvent(holiday: SeasonalPrefs['holiday']): SeasonalEvent | null {
  if (holiday === 'standard' || holiday === 'auto') return null;
  if (holiday === 'christmas') return fixed('christmas', 'Noël', 'christmas', 12, 1, 31, '🎄');
  return fixed('new-year', 'Nouvel An', 'newyear', 1, 1, 3, '🎆');
}

export function getSeasonalEvent(now = new Date(), prefs = loadSeasonalPrefs()): SeasonalEvent | null {
  if (!prefs.enabled) return null;
  if (prefs.holiday !== 'auto') return manualEvent(prefs.holiday);

  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  const candidates: SeasonalEvent[] = [
    fixed('new-year', 'Nouvel An', 'newyear', 1, 1, 2, '🎆'),
    fixed('valentine', 'Saint-Valentin', 'valentine', 2, 10, 5, '❤️'),
    fixed('halloween', 'Halloween', 'halloween', 10, 25, 7, '🎃'),
    fixed('christmas', 'Noël', 'christmas', 12, 1, 25, '🎄'),
    fixed('diwali', 'Diwali', 'diwali', 11, 8, 7, '🪔', ['IN', 'NP', 'LK', 'SG', 'MY']),
  ];

  const easter = easterDate(y);
  const easterStart = new Date(easter);
  easterStart.setDate(easter.getDate() - 3);
  const easterEnd = new Date(easter);
  easterEnd.setDate(easter.getDate() + 1);
  if (now >= easterStart && now <= easterEnd) {
    const [tintA, tintB] = tint('easter');
    candidates.push({ id: 'easter', name: 'Pâques', theme: 'easter', start: '', end: '', icon: '🌷', tintA, tintB });
  }
  const pentecost = new Date(easter);
  pentecost.setDate(easter.getDate() + 49);
  const pentecostStart = new Date(pentecost);
  pentecostStart.setDate(pentecost.getDate() - 1);
  if (now >= pentecostStart && now <= pentecost) {
    const [tintA, tintB] = tint('easter');
    candidates.push({ id: 'pentecost', name: 'Pentecôte', theme: 'easter', start: '', end: '', icon: '🕊️', tintA, tintB });
  }

  // Dates lunaires indicatives : à confirmer localement chaque année, jamais présentées comme officielles.
  const lunar: Record<number, { ramadan: string; eid: string; tabaski: string; holi: string; chinese: string }> = {
    2026: { ramadan: '2-18', eid: '3-20', tabaski: '5-27', holi: '3-4', chinese: '2-17' },
    2027: { ramadan: '2-8', eid: '3-10', tabaski: '5-17', holi: '3-22', chinese: '2-6' },
    2028: { ramadan: '1-28', eid: '2-27', tabaski: '5-6', holi: '3-11', chinese: '1-26' },
    2029: { ramadan: '1-16', eid: '2-15', tabaski: '4-25', holi: '3-1', chinese: '2-13' },
    2030: { ramadan: '1-6', eid: '2-5', tabaski: '4-14', holi: '3-20', chinese: '2-3' },
  };

  if (lunar[y]) {
    const rows: [string, string, string, string, keyof (typeof lunar)[number], string, string][] = [
      ['holi', 'Holi', 'diwali', '🎨', 'holi', '1', 'IN,NP'],
      ['chinese-new-year', 'Nouvel An lunaire', 'newyear', '🏮', 'chinese', '2', 'CN,SG,MY,VN'],
    ];
    for (const [id, name, theme, icon, field, days, regions] of rows) {
      const [mm, dd] = lunar[y][field].split('-').map(Number);
      const date = new Date(y, mm - 1, dd);
      const far = Math.abs((now.getTime() - date.getTime()) / 86400000) > Number(days);
      if (!far && (prefs.regionMode === 'international' || regions.split(',').includes(countryCode(prefs)))) {
        const [tintA, tintB] = tint(theme);
        candidates.push({ id, name, theme, start: '', end: '', icon, tintA, tintB });
      }
    }
  }

  if (prefs.religious && lunar[y]) {
    const rows: [string, string, string, string][] = [
      ['ramadan', 'Ramadan', 'ramadan', '🌙'],
      ['eid', 'Aïd el-Fitr', 'eid', '✨'],
      ['tabaski', 'Tabaski / Aïd el-Adha', 'tabaski', '🌙'],
    ];
    for (const [id, name, theme, icon] of rows) {
      const [mm, dd] = lunar[y][id as 'ramadan'].split('-').map(Number);
      const date = new Date(y, mm - 1, dd);
      const delta = Math.abs((now.getTime() - date.getTime()) / 86400000);
      if (delta <= (id === 'ramadan' ? 29 : 2)) {
        const [tintA, tintB] = tint(theme);
        candidates.push({ id, name, theme, start: '', end: '', icon, tintA, tintB });
      }
    }
  }

  const country = countryCode(prefs);
  const inRange = (e: SeasonalEvent) => {
    if (['easter', 'pentecost', 'ramadan', 'eid', 'tabaski', 'holi', 'chinese-new-year'].includes(e.id)) return true;
    const [sm, sd] = e.start.split('-').map(Number);
    const [em, ed] = e.end.split('-').map(Number);
    const n = m * 100 + d;
    return n >= sm * 100 + sd && n <= em * 100 + ed;
  };

  return (
    candidates.find(
      (e) => (!e.region || prefs.regionMode === 'international' || e.region.includes(country)) && inRange(e)
    ) || null
  );
}
