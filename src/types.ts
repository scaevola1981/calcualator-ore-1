
export interface WorkSession {
  id?: string;
  startTime: Date;
  endTime: Date;
  modeFlag?: boolean; // Legacy - kept for compatibility, always false
}

export type SalaryMode = 'hourly' | 'monthly';

export type SpecialDayType = 'CO' | 'CM' | 'RECUPERARE' | 'INVOIRE' | 'LIBER_PLATIT';

export interface SpecialDay {
  date: string; // YYYY-MM-DD
  type: SpecialDayType;
  notes?: string;
}

export type WorkProfileId = 'factory_8h' | 'shift_12_24' | 'standard_8h' | 'custom';
export type OvertimeCalcMode = 'daily' | 'monthly';
export type BreakDeductionMode = 'none' | 'overtime_only' | 'total';
export type MealTicketRule = 'weekdays_only' | 'worked_days_capped';

export interface WorkScheduleRules {
  workProfile: WorkProfileId;
  overtimeCalcMode: OvertimeCalcMode;
  weekendIsOvertime: boolean;
  holidayIsOvertime: boolean;
  breakMinutes: number;
  breakMode: BreakDeductionMode;
  deductBreakFromNight: boolean;
  overtimePayPercent: number;       // e.g. 200 (Avicarvil), 175 (legal min)
  overtimePayslipRatio: number;     // 0.5 = 1:2 rule (Avicarvil), 1.0 = 1:1
  nightBonusPercent: number;        // e.g. 25
  weekendBonusPercent: number;      // e.g. 1 (Avicarvil), 5 (typical 12/24), 0
  mealTicketRule: MealTicketRule;
  personalDeductionEnabled: boolean;
  shift12DayStart?: string;         // HH:MM, default '07:00'
  shift12DayEnd?: string;           // HH:MM, default '19:00'
  shift12NightStart?: string;       // HH:MM, default '19:00'
  shift12NightEnd?: string;         // HH:MM, default '07:00'
}

export interface AppSettings extends Partial<WorkScheduleRules> {
  normalHoursLimit: number;
  hasNoLimit: boolean; // Legacy - kept for compatibility, always false (detailed mode)
  hourlyRate: number;
  currency: 'RON' | 'EUR';
  salaryMode: SalaryMode;
  monthlySalary: number;
  workingDaysPerMonth: number;
  salaryIsGross?: boolean;
  taxRatePercent?: number;
  grossSalary?: number; // Salariu brut de încadrare
  sporRegieFixed?: number;
  overtimeMultiplier?: number;
  overtimePercentage?: number;

  theme: 'light' | 'dark';
  legalHolidays: string[];

  // User & Employee Settings (Pentru Rapoarte & Pontaj)
  userName?: string;
  employeeId?: string;
  companyName?: string;
  department?: string;
  jobTitle?: string;
  standardAdvance?: number;
  mealTicketValue?: number;

  specialDays?: SpecialDay[];
  smartAlertsEnabled?: boolean;
  notificationSoundEnabled?: boolean;
  onboardingCompleted?: boolean;
}
