export interface PayrollInputs {
  grossBaseSalary: number;     // Salariu brut de încadrare
  workingDaysInMonth: number;  // Zile lucrătoare în lună
  normalHours: number;         // Ore regie / normale
  nightHours: number;          // Ore noapte (22:00 - 06:00)
  overtimeHours: number;       // Ore suplimentare (decontate pe fluturaș)
  vacationDays: number;        // Concediu de odihnă (zile CO)
  weekendBonusPercent: number; // Spor weekend (%)
  primaOS: number;             // Prima OS / alte prime brute
  mealTicketsCount: number;    // Număr tichete de masă
  mealTicketValue: number;     // Valoare per tichet (RON)
  advancePayment: number;      // Avans salariu (RON)
  overtimePayPercent?: number; // Implicit 200% (175% minim legal Codul Muncii)
  nightBonusPercent?: number;  // Implicit 25%
  personalDeductionEnabled?: boolean; // Implicit false pentru apeluri directe legacy
}

export interface PayrollBreakdown {
  hourlyRate: number;
  normalIncome: number;
  nightBonus: number;
  overtimeIncome: number;
  vacationIncome: number;
  weekendBonus: number;
  primaOS: number;
  mealTicketsTotal: number;
  grossTotal: number;
  cass: number;              // 10%
  cas: number;               // 25% (fără tichete)
  personalDeduction: number; // Deducere personală RO (0 dacă brut > minim + 2000)
  taxableIncome: number;
  incomeTax: number;         // 10%
  netSalary: number;         // Banii net pe card (fără tichete)
  advancePayment: number;
  restDePlata: number;       // Lichidare pe card (Salariu Net - Avans)
}

/**
 * Calculează deducerea personală lunară de bază (0 persoane în întreținere)
 * conform Codului Fiscal RO (salariu minim brut 4.050 RON, prag 6.050 RON).
 */
export function calculateRomanianPersonalDeduction(
  grossMonthly: number,
  minimumWage: number = 4050
): number {
  if (grossMonthly <= 0 || grossMonthly > minimumWage + 2000) {
    return 0;
  }
  if (grossMonthly <= minimumWage) {
    return Math.round(minimumWage * 0.20);
  }
  const bracket = Math.ceil((grossMonthly - minimumWage) / 50);
  const percent = Math.max(0, 20 - bracket * 0.5);
  return Math.round(minimumWage * (percent / 100));
}

export function calculatePayroll(inputs: PayrollInputs): PayrollBreakdown {
  const {
    grossBaseSalary,
    workingDaysInMonth,
    normalHours,
    nightHours,
    overtimeHours,
    vacationDays,
    weekendBonusPercent,
    primaOS,
    mealTicketsCount,
    mealTicketValue,
    advancePayment,
    overtimePayPercent = 200,
    nightBonusPercent = 25,
    personalDeductionEnabled = false,
  } = inputs;

  const totalStandardHours = Math.max(1, workingDaysInMonth * 8);
  const hourlyRate = grossBaseSalary / totalStandardHours;

  // 1. Drepturi Salariale (Brut)
  const normalIncome = Math.round(normalHours * hourlyRate);
  const nightBonus = Math.round(nightHours * hourlyRate * (nightBonusPercent / 100));
  const overtimeIncome = Math.round(overtimeHours * hourlyRate * (overtimePayPercent / 100));
  const vacationIncome = Math.round(vacationDays * (hourlyRate * 8));
  const weekendBonus = Math.round(grossBaseSalary * (weekendBonusPercent / 100));
  const mealTicketsTotal = Math.round(mealTicketsCount * mealTicketValue);

  const grossTotal =
    normalIncome +
    nightBonus +
    overtimeIncome +
    vacationIncome +
    weekendBonus +
    primaOS +
    mealTicketsTotal;

  // 2. Taxe & Impozite (Conform legislației RO)
  const cass = Math.round(grossTotal * 0.10); // 10% Sănătate
  const casBase = Math.max(0, grossTotal - mealTicketsTotal); // Tichetele nu intră în baza CAS
  const cas = Math.round(casBase * 0.25); // 25% Pensii
  const personalDeduction = personalDeductionEnabled
    ? calculateRomanianPersonalDeduction(grossTotal)
    : 0;
  const taxableIncome = Math.max(0, grossTotal - cass - cas - personalDeduction);
  const incomeTax = Math.round(taxableIncome * 0.10); // 10% Impozit pe Venit

  // 3. Salariu Net (Banii pe card, fără contravaloarea tichetelor)
  const netSalary = Math.max(0, grossTotal - cass - cas - incomeTax - mealTicketsTotal);

  // 4. Rest de Plată (Lichidare)
  const restDePlata = Math.max(0, netSalary - advancePayment);

  return {
    hourlyRate: Number(hourlyRate.toFixed(2)),
    normalIncome,
    nightBonus,
    overtimeIncome,
    vacationIncome,
    weekendBonus,
    primaOS,
    mealTicketsTotal,
    grossTotal,
    cass,
    cas,
    personalDeduction,
    taxableIncome,
    incomeTax,
    netSalary,
    advancePayment,
    restDePlata,
  };
}

/**
 * Conversie ore suplimentare reale -> ore declarate pe fluturaș.
 * Exemplu Avicarvil (ratio 0.5): 46h reale -> 23h × 200%.
 * Exemplu Standard / 12/24 (ratio 1.0): 20h reale -> 20h × 175%.
 */
export function realOvertimeToPayslipHours(
  realOvertimeHours: number,
  ratio: number = 0.5
): number {
  return Number((Math.max(0, realOvertimeHours) * ratio).toFixed(2));
}

export function payslipHoursToRealOvertime(
  payslipHours: number,
  ratio: number = 0.5
): number {
  const safeRatio = ratio > 0 ? ratio : 1;
  return Number((Math.max(0, payslipHours) / safeRatio).toFixed(2));
}
