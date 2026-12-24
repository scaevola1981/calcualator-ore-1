export interface HolidayEntry {
  date: string; // YYYY-MM-DD
  name: string;
}

const FIXED_HOLIDAYS: { month: number; day: number; name: string }[] = [
  { month: 1, day: 1, name: "Anul Nou" },
  { month: 1, day: 2, name: "Anul Nou" },
  { month: 1, day: 6, name: "Boboteaza" },
  { month: 1, day: 7, name: "Sfântul Ioan Botezătorul" },
  { month: 1, day: 24, name: "Ziua Unirii Principatelor Române" },
  { month: 5, day: 1, name: "Ziua Muncii" },
  { month: 6, day: 1, name: "Ziua Copilului" },
  { month: 8, day: 15, name: "Adormirea Maicii Domnului" },
  { month: 11, day: 30, name: "Sfântul Andrei" },
  { month: 12, day: 1, name: "Ziua Națională" },
  { month: 12, day: 25, name: "Crăciunul" },
  { month: 12, day: 26, name: "A doua zi de Crăciun" },
];

const formatISODate = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const addDays = (date: Date, days: number): Date => {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() + days);
  return result;
};

/**
 * Calculează data Paștelui Ortodox folosind algoritmul Meeus (calendar iulian -> gregorian).
 * Valabil pentru anii 1900–2099 (diferență fixă de +13 zile).
 */
export const getOrthodoxEaster = (year: number): Date => {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const monthJulian = Math.floor((d + e + 114) / 31); // 3 = Martie, 4 = Aprilie
  const dayJulian = ((d + e + 114) % 31) + 1;

  // Convertire la calendar gregorian (+13 zile pentru secolele XX-XXI)
  const julianAsLocal = new Date(year, monthJulian - 1, dayJulian);
  return addDays(julianAsLocal, 13);
};

export const getRomanianLegalHolidaysForYear = (year: number): HolidayEntry[] => {
  const easter = getOrthodoxEaster(year);
  const byDate = new Map<string, string>();

  const addEntry = (dateStr: string, name: string) => {
    const existing = byDate.get(dateStr);
    if (existing && existing !== name) {
      byDate.set(dateStr, `${existing} / ${name}`);
    } else {
      byDate.set(dateStr, name);
    }
  };

  for (const h of FIXED_HOLIDAYS) {
    const dateStr = `${year}-${String(h.month).padStart(2, "0")}-${String(h.day).padStart(2, "0")}`;
    addEntry(dateStr, h.name);
  }

  addEntry(formatISODate(addDays(easter, -2)), "Vinerea Mare");
  addEntry(formatISODate(easter), "Paștele Ortodox");
  addEntry(formatISODate(addDays(easter, 1)), "A doua zi de Paște");
  addEntry(formatISODate(addDays(easter, 49)), "Rusalii");
  addEntry(formatISODate(addDays(easter, 50)), "A doua zi de Rusalii");

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, name]) => ({ date, name }));
};

const holidayNameCache = new Map<number, Map<string, string>>();

export const getHolidayName = (dateStr: string): string | undefined => {
  const year = parseInt(dateStr.slice(0, 4), 10);
  if (Number.isNaN(year) || year < 1900 || year > 2099) return undefined;

  let yearMap = holidayNameCache.get(year);
  if (!yearMap) {
    yearMap = new Map(getRomanianLegalHolidaysForYear(year).map((h) => [h.date, h.name]));
    holidayNameCache.set(year, yearMap);
  }
  return yearMap.get(dateStr);
};

export const mergeLegalHolidays = (
  existing: string[] = [],
  startYear: number = 2025,
  endYear: number = 2030
): string[] => {
  const set = new Set<string>(existing);
  for (let y = startYear; y <= endYear; y++) {
    for (const h of getRomanianLegalHolidaysForYear(y)) {
      set.add(h.date);
    }
  }
  return Array.from(set).sort();
};

export const LEGAL_HOLIDAYS: string[] = mergeLegalHolidays([], 2025, 2030);

export const LEGAL_HOLIDAYS_2025 = LEGAL_HOLIDAYS;
