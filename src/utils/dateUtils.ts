export const getBusinessDaysInMonth = (date: Date): number => {
  const year = date.getFullYear();
  const month = date.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let businessDays = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const day = new Date(year, month, d).getDay();
    if (day !== 0 && day !== 6) { // 0 = Sunday, 6 = Saturday
      businessDays++;
    }
  }
  return businessDays;
};

export const getLocalISODate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const parseLocalISODate = (dateStr: string): Date => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const isWeekendOrHoliday = (date: Date, legalHolidays: string[] = []): boolean => {
  const day = date.getDay();
  if (day === 0 || day === 6) return true;
  return legalHolidays.includes(getLocalISODate(date));
};

export const getWorkingDaysInMonth = (
  year: number,
  month: number,
  holidays: string[] = []
): number => {
  if (year < 2000 || year > 2100 || month < 0 || month > 11) return 21;

  let count = 0;
  for (let day = 1; day <= 31; day++) {
    const date = new Date(year, month, day);
    if (date.getMonth() !== month) break;

    if (!isWeekendOrHoliday(date, holidays)) {
      count++;
    }
  }
  return count > 0 ? count : 21;
};
