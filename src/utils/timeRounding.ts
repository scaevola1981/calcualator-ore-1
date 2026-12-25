import type { AppSettings, WorkScheduleRules, WorkSession } from '../types';
import { getLocalISODate, getWorkingDaysInMonth, isWeekendOrHoliday, parseLocalISODate } from './dateUtils';
import { resolveWorkRules } from './workProfiles';

/**
 * Calculează tariful orar bazat pe salariu lunar
 * Formula: Salariu lunar / (zile lucratoare × 8 ore)
 */
export const calculateHourlyRate = (monthlySalary: number, workingDaysPerMonth: number): number => {
  if (workingDaysPerMonth <= 0) return 0;
  return monthlySalary / (workingDaysPerMonth * 8);
};

/**
 * Rotunjire Timp: FĂRĂ rotunjire la intrare/ieșire (se înregistrează timpul real de lucru)
 */
export const roundEntryTime = (date: Date): Date => {
  return new Date(date);
};

export const roundExitTime = (date: Date): Date => {
  return new Date(date);
};

/**
 * Calculează durata efectivă de lucru (timpul total lucrat, fără scădere de pauză).
 */
export const calculateDurationWithBreak = (start: Date, end: Date): number => {
  const diffMs = new Date(end).getTime() - new Date(start).getTime();
  const hours = diffMs / (1000 * 60 * 60);
  return Math.max(0, hours);
};

/**
 * Calculează tariful orar efectiv ținând cont dacă salariul introdus este brut și de o rată de impozitare/retineri.
 * - Dacă `salaryMode` este `monthly`, folosește `monthlySalary` împărțit la (workingDaysPerMonth * 8)
 *   și, dacă `salaryIsGross` este adevărată, aplică `taxRatePercent` pentru a obține valoarea netă folosită la calcul.
 * - Dacă `salaryMode` este `hourly` => folosește `hourlyRate` direct.
 */
export const calculateEffectiveHourlyRate = (
  salaryMode: 'monthly' | 'hourly',
  monthlySalary: number,
  workingDaysPerMonth: number,
  hourlyRate: number,
  salaryIsGross: boolean = true,
  taxRatePercent: number = 0
): number => {
  if (salaryMode === 'monthly' && monthlySalary > 0 && workingDaysPerMonth > 0) {
    let base = monthlySalary;
    if (salaryIsGross && taxRatePercent > 0) {
      const factor = 1 - taxRatePercent / 100;
      base = base * factor;
    }
    return calculateHourlyRate(base, workingDaysPerMonth);
  }

  return hourlyRate;
};

/**
 * Calculează salariul pentru ore normale și overtime
 * Overtime = tarif normal × 2 (spor 100%)
 */
export const calculateSalary = (
  normalHours: number,
  overtimeHours: number,
  hourlyRate: number,
  overtimeMultiplier: number = 1
): { normalPay: number; overtimePay: number; totalPay: number } => {
  const normalPay = normalHours * hourlyRate;
  const overtimePay = overtimeHours * (hourlyRate * overtimeMultiplier);

  return {
    normalPay,
    overtimePay,
    totalPay: normalPay + overtimePay
  };
};

/**
 * Împarte orele între "normale" și "suplimentare" ținând cont de weekend și sărbători legale.
 * Regula: Dacă ziua este Sâmbătă(6), Duminică(0), sau o sărbătoare legală → toate orele sunt ore suplimentare.
 */
export const splitHoursByDay = (
  totalHours: number,
  date: Date,
  normalLimit: number = 8,
  hasNoLimit: boolean = false,
  legalHolidays: string[] = []
): { normalHours: number; overtimeHours: number } => {
  const day = date.getDay();
  const isWeekend = day === 0 || day === 6;

  // Format date to local YYYY-MM-DD for comparison
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const dayOfMonth = String(date.getDate()).padStart(2, '0');
  const dateString = `${year}-${month}-${dayOfMonth}`;
  const isLegalHoliday = legalHolidays.includes(dateString);

  if (isWeekend || isLegalHoliday) {
    if (hasNoLimit) {
      return { normalHours: totalHours, overtimeHours: 0 };
    }
    // În weekend sau sărbătoare legală, se scade pauza de 0.5h dacă s-a lucrat peste 30 min
    const overtimeHours = totalHours > 0.5 ? totalHours - 0.5 : totalHours;
    return { normalHours: 0, overtimeHours };
  }

  if (hasNoLimit) {
    return { normalHours: totalHours, overtimeHours: 0 };
  }

  const normalHours = Math.min(totalHours, normalLimit);
  const rawOvertime = Math.max(0, totalHours - normalLimit);
  // Se scade jumătatea de oră (30 min) exclusiv din orele suplimentare
  // Ex: 8h normale + 2h suplimentare => 8h normale și 1.5h suplimentare
  const overtimeHours = rawOvertime > 0 ? Math.max(0, rawOvertime - 0.5) : 0;

  return { normalHours, overtimeHours };
};

/**
 * Splits a session that may span multiple calendar days into per-day sessions.
 * Each returned session has start/end constrained to the same calendar date.
 */
export const splitSessionByDay = (session: { startTime: Date; endTime: Date }) => {
  const segments: { startTime: Date; endTime: Date }[] = [];
  let curStart = new Date(session.startTime);
  const end = new Date(session.endTime);

  while (curStart < end) {
    const dayEnd = new Date(curStart);
    dayEnd.setHours(23, 59, 59, 999);
    const segEnd = dayEnd < end ? dayEnd : end;
    segments.push({ startTime: new Date(curStart), endTime: new Date(segEnd) });
    curStart = new Date(segEnd.getTime() + 1);
  }

  return segments;
};

/**
 * Calculates hours worked during night interval (22:00 - 06:00).
 * Assumes start and end are on the same calendar day (handled by splitSessionByDay elsewhere) OR handles crossing midnight if simpler.
 * 
 * Logic:
 * Night intervals on any given day D:
 * 1. 00:00 - 06:00 (Early Morning)
 * 2. 22:00 - 24:00 (Late Night)
 */
export const calculateNightHours = (startTime: Date, endTime: Date): number => {
  const start = startTime.getTime();
  const end = endTime.getTime();

  if (start >= end) return 0;

  // We are processing a segment. Ideally we split by day first.
  // But let's handle "intersection with night windows".
  // A session might span multiple days, but usually we split sessions before calling this or we handle it here.
  // The user requirement says "extract separate hours... sum them up".

  // Let's rely on the input being a continuous block. We'll iterate day by day.
  let current = new Date(start);
  let totalNightMs = 0;

  while (current.getTime() < end) {
    // Analyze current day
    const currentYear = current.getFullYear();
    const currentMonth = current.getMonth();
    const currentDate = current.getDate();

    // Define windows for this specific day
    // Window 1: 00:00 - 06:00
    const w1Start = new Date(currentYear, currentMonth, currentDate, 0, 0, 0).getTime();
    const w1End = new Date(currentYear, currentMonth, currentDate, 6, 0, 0).getTime();

    // Window 2: 22:00 - 24:00 (which is 00:00 next day)
    const w2Start = new Date(currentYear, currentMonth, currentDate, 22, 0, 0).getTime();
    const w2End = new Date(currentYear, currentMonth, currentDate + 1, 0, 0, 0).getTime();

    // Intersection with session end
    // We process until end of this day or end of session, whichever is simpler.
    // Actually, let's just use the windows against the full session range, assuming the windows repeat?
    // No, safest is to check intersection of [current, end] with [w1Start, w1End] and [w2Start, w2End].

    // Check Window 1
    const overlap1Start = Math.max(start, w1Start);
    const overlap1End = Math.min(end, w1End);
    if (overlap1End > overlap1Start) {
      totalNightMs += (overlap1End - overlap1Start);
    }

    // Check Window 2
    const overlap2Start = Math.max(start, w2Start);
    const overlap2End = Math.min(end, w2End);
    if (overlap2End > overlap2Start) {
      totalNightMs += (overlap2End - overlap2Start);
    }

    // Move to next day
    const nextDay = new Date(currentYear, currentMonth, currentDate + 1, 0, 0, 0);
    if (nextDay.getTime() >= end) break; // Finished
    current = nextDay;
    // Important: We must ensure we don't double count if we iterate.
    // But the logic above checks intersection of (start, end) with specific windows of Day X.
    // Since windows of Day X are disjoint from windows of Day X+1, this is safe.
  }

  return totalNightMs / (1000 * 60 * 60);
};

/**
 * Scade pauza de masă (implicit 30 min = 0.5h) din orele de noapte pentru turele lungi (>6h)
 * care au peste durata pauzei în intervalul 22:00 - 06:00 (când regula profilului o cere).
 */
export const calculateEffectiveNightHours = (
  rawNightHours: number,
  totalDayHours: number,
  deductBreakFromNight: boolean = true,
  breakMinutes: number = 30
): number => {
  const breakH = Math.max(0, breakMinutes) / 60;
  if (deductBreakFromNight && breakH > 0 && totalDayHours > 6 && rawNightHours > breakH) {
    return Math.max(0, rawNightHours - breakH);
  }
  return Math.max(0, rawNightHours);
};

export interface DailyBreakdown {
  grossDuration: number;
  normalHours: number;
  overtimeHours: number;
  rawNightHours: number;
  nightHours: number;
  totalHours: number;
  isWeekend: boolean;
  isHoliday: boolean;
  hasMealTicket: boolean;
}

export const calculateDailyBreakdown = (
  sessions: Pick<WorkSession, 'startTime' | 'endTime'>[],
  date: Date,
  normalLimit: number = 8,
  hasNoLimit: boolean = false,
  legalHolidays: string[] = [],
  rulesOverride?: Partial<WorkScheduleRules>
): DailyBreakdown => {
  const rules = resolveWorkRules(rulesOverride);
  const breakH = Math.max(0, rules.breakMinutes) / 60;

  const grossDuration = sessions.reduce(
    (acc, s) => acc + calculateDurationWithBreak(new Date(s.startTime), new Date(s.endTime)),
    0
  );
  const rawNightHours = sessions.reduce(
    (acc, s) => acc + calculateNightHours(new Date(s.startTime), new Date(s.endTime)),
    0
  );

  const day = date.getDay();
  const isWeekend = day === 0 || day === 6;
  const dateString = getLocalISODate(date);
  const isHoliday = legalHolidays.includes(dateString);

  let normalHours = 0;
  let overtimeHours = 0;

  const isSpecialOvertimeDay =
    (isHoliday && rules.holidayIsOvertime) || (isWeekend && rules.weekendIsOvertime);

  if (hasNoLimit) {
    normalHours = grossDuration;
    overtimeHours = 0;
  } else if (isSpecialOvertimeDay) {
    normalHours = 0;
    if (rules.breakMode !== 'none' && breakH > 0 && grossDuration > breakH) {
      overtimeHours = grossDuration - breakH;
    } else {
      overtimeHours = grossDuration;
    }
  } else if (rules.overtimeCalcMode === 'monthly') {
    // Regim ture (ex: 12/24): toate orele din zi (inclusiv weekend dacă weekendIsOvertime=false)
    // intră inițial la ore normale; depășirea normei lunare se calculează la nivel de lună.
    if (rules.breakMode === 'total' && breakH > 0 && grossDuration > 6) {
      normalHours = Math.max(0, grossDuration - breakH);
    } else {
      normalHours = grossDuration;
    }
    overtimeHours = 0;
  } else {
    // Mod zilnic (8h)
    const effectiveTotal =
      rules.breakMode === 'total' && breakH > 0 && grossDuration > 6
        ? Math.max(0, grossDuration - breakH)
        : grossDuration;
    normalHours = Math.min(effectiveTotal, normalLimit);
    const rawOvertime = Math.max(0, effectiveTotal - normalLimit);
    if (rules.breakMode === 'overtime_only' && breakH > 0 && rawOvertime > 0) {
      overtimeHours = Math.max(0, rawOvertime - breakH);
    } else {
      overtimeHours = rawOvertime;
    }
  }

  const nightHours = calculateEffectiveNightHours(
    rawNightHours,
    grossDuration,
    rules.deductBreakFromNight,
    rules.breakMinutes
  );
  const totalHours = normalHours + overtimeHours;
  const hasMealTicket =
    rules.mealTicketRule === 'worked_days_capped'
      ? grossDuration > 0
      : !isWeekend && !isHoliday && grossDuration > 0;

  return {
    grossDuration,
    normalHours,
    overtimeHours,
    rawNightHours,
    nightHours,
    totalHours,
    isWeekend,
    isHoliday,
    hasMealTicket,
  };
};

export interface MonthlyStats {
  normalHours: number;
  overtimeHours: number;
  nightHours: number;
  daysWorked: number;
  ticketDaysCount: number;
  coDays: number;
  cmDays: number;
  recuperareDays: number;
  invoireDays: number;
  liberPlatitDays: number;
}

export const calculateMonthlyStats = (
  sessions: WorkSession[],
  year: number,
  month: number, // 0-indexed
  settings: Partial<AppSettings>
): MonthlyStats => {
  const startOfMonth = new Date(year, month, 1, 0, 0, 0, 0);
  const endOfMonth = new Date(year, month + 1, 0, 23, 59, 59, 999);
  const legalHolidays = settings.legalHolidays || [];
  const normalLimit = settings.normalHoursLimit || 8;
  const hasNoLimit = settings.hasNoLimit ?? false;
  const rules = resolveWorkRules(settings);

  const sessionsByDay = new Map<string, WorkSession[]>();
  sessions.forEach((s) => {
    const sStart = new Date(s.startTime);
    if (sStart >= startOfMonth && sStart <= endOfMonth) {
      const k = getLocalISODate(sStart);
      if (!sessionsByDay.has(k)) sessionsByDay.set(k, []);
      sessionsByDay.get(k)!.push(s);
    }
  });

  let regularHours = 0;
  let holidayOvertimeHours = 0;
  let nightHours = 0;
  let daysWorked = 0;
  let weekdayTickets = 0;

  sessionsByDay.forEach((daySessions, dateStr) => {
    const date = parseLocalISODate(dateStr);
    const breakdown = calculateDailyBreakdown(
      daySessions,
      date,
      normalLimit,
      hasNoLimit,
      legalHolidays,
      rules
    );
    regularHours += breakdown.normalHours;
    holidayOvertimeHours += breakdown.overtimeHours;
    nightHours += breakdown.nightHours;
    if (breakdown.grossDuration > 0) daysWorked++;
    if (breakdown.hasMealTicket) weekdayTickets++;
  });

  let coDays = 0;
  let cmDays = 0;
  let recuperareDays = 0;
  let invoireDays = 0;
  let liberPlatitDays = 0;

  (settings.specialDays || []).forEach((sd) => {
    const [y, m] = sd.date.split('-').map(Number);
    if (y !== year || m !== month + 1) return;
    if (sessionsByDay.has(sd.date)) return;
    const d = parseLocalISODate(sd.date);
    if (isWeekendOrHoliday(d, legalHolidays)) return;

    if (sd.type === 'CO') coDays++;
    else if (sd.type === 'CM') cmDays++;
    else if (sd.type === 'RECUPERARE') recuperareDays++;
    else if (sd.type === 'INVOIRE') invoireDays++;
    else if (sd.type === 'LIBER_PLATIT') liberPlatitDays++;
  });

  const standardWorkingDays = getWorkingDaysInMonth(year, month, legalHolidays);

  let normalHours = regularHours;
  let overtimeHours = holidayOvertimeHours;

  if (rules.overtimeCalcMode === 'monthly' && !hasNoLimit) {
    // În regim lunar (ex: 12/24), orele normale lucrate sunt plafonate la norma lunii,
    // iar surplusul devine ore suplimentare (peste cele din sărbători legale).
    const effectiveMonthlyNorm = Math.max(
      0,
      (standardWorkingDays - coDays - recuperareDays - liberPlatitDays) * 8
    );
    normalHours = Math.min(regularHours, effectiveMonthlyNorm);
    overtimeHours = holidayOvertimeHours + Math.max(0, regularHours - effectiveMonthlyNorm);
  }

  const ticketDaysCount =
    rules.mealTicketRule === 'worked_days_capped'
      ? Math.min(daysWorked, Math.max(0, standardWorkingDays - coDays))
      : weekdayTickets;

  return {
    normalHours: Number(normalHours.toFixed(2)),
    overtimeHours: Number(overtimeHours.toFixed(2)),
    nightHours: Number(nightHours.toFixed(2)),
    daysWorked,
    ticketDaysCount,
    coDays,
    cmDays,
    recuperareDays,
    invoireDays,
    liberPlatitDays,
  };
};

export const hasSessionOverlap = (
  candidate: { startTime: Date; endTime: Date },
  existingSessions: WorkSession[],
  ignoreIdentifier?: string | number | null
): boolean => {
  const newStart = new Date(candidate.startTime).getTime();
  const newEnd = new Date(candidate.endTime).getTime();

  return existingSessions.some((existing, idx) => {
    const isCurrent =
      ignoreIdentifier !== null &&
      ignoreIdentifier !== undefined &&
      ((existing.id && existing.id === ignoreIdentifier) ||
        idx === ignoreIdentifier ||
        String(existing.id) === String(ignoreIdentifier) ||
        String(idx) === String(ignoreIdentifier));
    if (isCurrent) return false;

    const exStart = new Date(existing.startTime).getTime();
    const exEnd = new Date(existing.endTime).getTime();
    return newStart < exEnd && newEnd > exStart;
  });
};
