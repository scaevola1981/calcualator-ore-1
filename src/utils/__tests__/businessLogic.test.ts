import { describe, it, expect } from 'vitest';
import {
  calculatePayroll,
  payslipHoursToRealOvertime,
  realOvertimeToPayslipHours,
} from '../payrollCalculator';
import {
  LEGAL_HOLIDAYS,
  getHolidayName,
  getRomanianLegalHolidaysForYear,
  mergeLegalHolidays,
} from '../holidays';
import { getWorkingDaysInMonth, parseLocalISODate } from '../dateUtils';
import {
  calculateDailyBreakdown,
  calculateEffectiveNightHours,
  calculateMonthlyStats,
  hasSessionOverlap,
} from '../timeRounding';
import { generateMonthlyReport } from '../reportExporter';
import { parsePayslipText } from '../payslipParser';
import type { AppSettings, WorkSession } from '../../types';

const baseSettings: AppSettings = {
  normalHoursLimit: 8,
  hasNoLimit: false,
  hourlyRate: 26.25,
  currency: 'RON',
  salaryMode: 'monthly',
  monthlySalary: 4200,
  grossSalary: 7180,
  workingDaysPerMonth: 20,
  salaryIsGross: false,
  taxRatePercent: 0,
  overtimeMultiplier: 1,
  theme: 'light',
  legalHolidays: LEGAL_HOLIDAYS,
  userName: 'Dorobanțu Nicolae-Florin',
  employeeId: 'AFD1270',
  companyName: 'AVICARVIL FOOD & DISTRIBUTION',
  department: 'Întreținere și mentenanță',
  jobTitle: 'Lăcătuș mecanic',
  standardAdvance: 1500,
  mealTicketValue: 22,
  sporRegieFixed: 71.8,
  specialDays: [],
};

describe('Golden Test — Fluturaș Noiembrie 2026 (Avicarvil)', () => {
  it('reproduces every single line of the November 2026 payslip with 0 RON error', () => {
    const workingDays = getWorkingDaysInMonth(2026, 10, LEGAL_HOLIDAYS); // Nov = month 10 (0-indexed)
    expect(workingDays).toBe(20); // 21 L-V minus 30 Nov (Sf. Andrei)

    const result = calculatePayroll({
      grossBaseSalary: 7180,
      workingDaysInMonth: workingDays,
      normalHours: 160,
      nightHours: 30.9,
      overtimeHours: 23,
      vacationDays: 0,
      weekendBonusPercent: 1,
      primaOS: 0,
      mealTicketsCount: 20,
      mealTicketValue: 22,
      advancePayment: 1500,
    });

    expect(result.hourlyRate).toBe(44.88);
    expect(result.normalIncome).toBe(7180);
    expect(result.nightBonus).toBe(347);
    expect(result.overtimeIncome).toBe(2064);
    expect(result.weekendBonus).toBe(72);
    expect(result.mealTicketsTotal).toBe(440);
    expect(result.grossTotal).toBe(10103);
    expect(result.cass).toBe(1010);
    expect(result.cas).toBe(2416);
    expect(result.taxableIncome).toBe(6677);
    expect(result.incomeTax).toBe(668);
    expect(result.netSalary).toBe(5569);
    expect(result.restDePlata).toBe(4069);
  });

  it('converts between real overtime hours and 200% payslip hours (1:2 rule)', () => {
    expect(realOvertimeToPayslipHours(46)).toBe(23);
    expect(realOvertimeToPayslipHours(44.5)).toBe(22.25);
    expect(payslipHoursToRealOvertime(23)).toBe(46);
  });
});

describe('Daily Breakdown & Night Meal Break (-30m)', () => {
  it('calculates Schimbul 1 (06:30–16:30) correctly', () => {
    const date = new Date(2026, 10, 2); // Mon Nov 2, 2026
    const b = calculateDailyBreakdown(
      [{ startTime: new Date(2026, 10, 2, 6, 30), endTime: new Date(2026, 10, 2, 16, 30) }],
      date,
      8,
      false,
      LEGAL_HOLIDAYS
    );
    expect(b.normalHours).toBe(8);
    expect(b.overtimeHours).toBe(1.5);
    expect(b.nightHours).toBe(0);
    expect(b.hasMealTicket).toBe(true);
  });

  it('calculates Schimbul 1 scurt (06:30–15:00) correctly', () => {
    const date = new Date(2026, 10, 2);
    const b = calculateDailyBreakdown(
      [{ startTime: new Date(2026, 10, 2, 6, 30), endTime: new Date(2026, 10, 2, 15, 0) }],
      date,
      8,
      false,
      LEGAL_HOLIDAYS
    );
    expect(b.normalHours).toBe(8);
    expect(b.overtimeHours).toBe(0);
    expect(b.nightHours).toBe(0);
    expect(b.hasMealTicket).toBe(true);
  });

  it('calculates Schimbul 2 (16:30–02:30) deducting 30m break from night hours', () => {
    const date = new Date(2026, 10, 3); // Tue Nov 3, 2026
    const b = calculateDailyBreakdown(
      [{ startTime: new Date(2026, 10, 3, 16, 30), endTime: new Date(2026, 10, 4, 2, 30) }],
      date,
      8,
      false,
      LEGAL_HOLIDAYS
    );
    expect(b.normalHours).toBe(8);
    expect(b.overtimeHours).toBe(1.5);
    expect(b.rawNightHours).toBe(4.5);
    expect(b.nightHours).toBe(4.0);
    expect(b.hasMealTicket).toBe(true);
  });

  it('calculates Saturday shift as 100% overtime minus 30m break and no meal ticket', () => {
    const sat = new Date(2026, 10, 7); // Sat Nov 7, 2026
    const b = calculateDailyBreakdown(
      [{ startTime: new Date(2026, 10, 7, 6, 30), endTime: new Date(2026, 10, 7, 16, 30) }],
      sat,
      8,
      false,
      LEGAL_HOLIDAYS
    );
    expect(b.normalHours).toBe(0);
    expect(b.overtimeHours).toBe(9.5);
    expect(b.hasMealTicket).toBe(false);
  });

  it('does not deduct break from <= 0.5h night overlap', () => {
    expect(calculateEffectiveNightHours(0.5, 9)).toBe(0.5);
    expect(calculateEffectiveNightHours(4.5, 10)).toBe(4.0);
    expect(calculateEffectiveNightHours(2.0, 4)).toBe(2.0);
  });
});

describe('Monthly Stats & Report Exporter — Special Days & Bounds', () => {
  it('ignores CO placed on Sunday 2026-11-01 and counts CO/LIBER_PLATIT only on weekdays', () => {
    const sessions: WorkSession[] = [
      { id: '1', startTime: new Date(2026, 10, 2, 6, 30), endTime: new Date(2026, 10, 2, 16, 30) }, // Nov 2 Mon
      { id: '2', startTime: new Date(2026, 11, 1, 6, 30), endTime: new Date(2026, 11, 1, 15, 0) },  // Dec 1 (future month!)
    ];
    const settings: AppSettings = {
      ...baseSettings,
      specialDays: [
        { date: '2026-11-01', type: 'CO' },            // Sunday -> MUST be ignored!
        { date: '2026-11-03', type: 'CO' },            // Tuesday -> +8h, 1 CO day
        { date: '2026-11-04', type: 'LIBER_PLATIT' },  // Wednesday -> +8h
        { date: '2026-11-30', type: 'CO' },            // Legal holiday -> MUST be ignored!
      ],
    };

    const stats = calculateMonthlyStats(sessions, 2026, 10, settings);
    expect(stats.daysWorked).toBe(1);
    expect(stats.normalHours).toBe(8);
    expect(stats.overtimeHours).toBe(1.5);
    expect(stats.ticketDaysCount).toBe(1);
    expect(stats.coDays).toBe(1);
    expect(stats.liberPlatitDays).toBe(1);

    const report = generateMonthlyReport(sessions, 2026, 10, settings);
    expect(report.totals.totalCODays).toBe(1);
    expect(report.totals.totalNormal).toBe(24); // 8h worked + 8h CO + 8h LIBER_PLATIT
    const sunNov1 = report.days.find((d) => d.date === '2026-11-01')!;
    expect(sunNov1.normalHours).toBe(0);
    expect(sunNov1.statusLabel).toBe('Weekend');
    const wedNov4 = report.days.find((d) => d.date === '2026-11-04')!;
    expect(wedNov4.normalHours).toBe(8);
    expect(wedNov4.statusLabel).toBe('Liber Plătit');
  });

  it('parses local ISO dates without UTC shift', () => {
    const d = parseLocalISODate('2026-11-02');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(10);
    expect(d.getDate()).toBe(2);
  });
});

describe('Dynamic Romanian Legal Holidays (2025–2030)', () => {
  it('computes Orthodox Easter and legal holidays accurately for 2025–2028', () => {
    const h2025 = getRomanianLegalHolidaysForYear(2025).map((h) => h.date);
    expect(h2025).toContain('2025-04-18'); // Vinerea Mare
    expect(h2025).toContain('2025-04-20'); // Paște
    expect(h2025).toContain('2025-06-08'); // Rusalii

    const h2026 = getRomanianLegalHolidaysForYear(2026).map((h) => h.date);
    expect(h2026).toContain('2026-04-10');
    expect(h2026).toContain('2026-04-12');
    expect(h2026).toContain('2026-05-31');
    expect(h2026).toContain('2026-11-30');

    const h2027 = getRomanianLegalHolidaysForYear(2027).map((h) => h.date);
    expect(h2027).toContain('2027-04-30'); // Vinerea Mare 2027
    expect(h2027).toContain('2027-05-02'); // Paște 2027
    expect(h2027).toContain('2027-06-20'); // Rusalii 2027
    expect(h2027).toContain('2027-12-25');

    const h2028 = getRomanianLegalHolidaysForYear(2028).map((h) => h.date);
    expect(h2028).toContain('2028-04-14'); // Vinerea Mare 2028
    expect(h2028).toContain('2028-04-16'); // Paște 2028
    expect(h2028).toContain('2028-06-04'); // Rusalii 2028

    expect(getHolidayName('2027-05-02')).toBe('Paștele Ortodox');
    expect(getHolidayName('2026-11-30')).toBe('Sfântul Andrei');
    expect(mergeLegalHolidays(['2025-01-01'], 2025, 2030)).toContain('2030-12-26');
  });
});

describe('Payslip OCR Parser', () => {
  it('parses the November 2026 payslip text accurately', () => {
    const sample = `
DREPTURI SALARIALE % NR. BAZA CALCUL RON
Ore regie 160 44,88 7.180
Ore noapte 25 % 30,9 44,88 347
Ore suplimentare pla 200 % 23 44,88 2.064
Spor ore weekend 1 % 7180 72
Tichete masa 20 22 440
Venit brut 10.103
TAXE SI IMPOZITE % NR. BAZA CALCUL RON
Tichete masa (-) 20 22 440
Salariu net 5.569
Avans salariu 1500 1.500
Rest plata 4.069
`;
    const parsed = parsePayslipText(sample);
    expect(parsed.normalHours).toBe(160);
    expect(parsed.nightHours).toBe(30.9);
    expect(parsed.overtimeHours).toBe(23);
    expect(parsed.mealTicketsCount).toBe(20);
    expect(parsed.grossTotal).toBe(10103);
    expect(parsed.netSalary).toBe(5569);
    expect(parsed.advancePayment).toBe(1500);
    expect(parsed.restDePlata).toBe(4069);
  });

  it('does not discard valid values like 22 tickets, 25 night hours, or 100 overtime hours', () => {
    const sample = `
Ore noapte 25 % 25 44,88 281
Ore suplimentare pla 200 % 100 44,88 8.976
Tichete masa 22 22 484
Tichete masa (-) 22 22 484
`;
    const parsed = parsePayslipText(sample);
    expect(parsed.nightHours).toBe(25);
    expect(parsed.overtimeHours).toBe(100);
    expect(parsed.mealTicketsCount).toBe(22);
  });
});

describe('Session Overlap Guard', () => {
  const existing: WorkSession[] = [
    { id: 's1', startTime: new Date(2026, 10, 2, 6, 30), endTime: new Date(2026, 10, 2, 16, 30) },
  ];

  it('blocks duplicate or overlapping shifts and allows non-overlapping or self-edit', () => {
    expect(hasSessionOverlap({ startTime: new Date(2026, 10, 2, 6, 30), endTime: new Date(2026, 10, 2, 16, 30) }, existing)).toBe(true);
    expect(hasSessionOverlap({ startTime: new Date(2026, 10, 2, 15, 0), endTime: new Date(2026, 10, 2, 20, 0) }, existing)).toBe(true);
    expect(hasSessionOverlap({ startTime: new Date(2026, 10, 2, 16, 30), endTime: new Date(2026, 10, 3, 2, 0) }, existing)).toBe(false);
    expect(hasSessionOverlap({ startTime: new Date(2026, 10, 2, 7, 0), endTime: new Date(2026, 10, 2, 16, 30) }, existing, 's1')).toBe(false);
  });
});
