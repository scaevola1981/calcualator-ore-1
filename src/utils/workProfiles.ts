import type { AppSettings, WorkProfileId, WorkScheduleRules, WorkSession } from '../types';

export interface WorkProfilePreset {
  id: Exclude<WorkProfileId, 'custom'>;
  name: string;
  shortName: string;
  description: string;
  normalHoursLimit: number;
  rules: WorkScheduleRules;
}

export const WORK_PROFILE_PRESETS: Record<Exclude<WorkProfileId, 'custom'>, WorkProfilePreset> = {
  factory_8h: {
    id: 'factory_8h',
    name: 'Schimburi 8h (Fabrică)',
    shortName: 'Schimburi 8h',
    description: 'Normă 8h/zi, weekend & sărbători suplimentare, pauză 30m scăzută din suplim./noapte, 1:2 la 200%.',
    normalHoursLimit: 8,
    rules: {
      workProfile: 'factory_8h',
      overtimeCalcMode: 'daily',
      weekendIsOvertime: true,
      holidayIsOvertime: true,
      breakMinutes: 30,
      breakMode: 'overtime_only',
      deductBreakFromNight: true,
      overtimePayPercent: 200,
      overtimePayslipRatio: 0.5,
      nightBonusPercent: 25,
      weekendBonusPercent: 1,
      mealTicketRule: 'weekdays_only',
      personalDeductionEnabled: true,
    },
  },
  shift_12_24: {
    id: 'shift_12_24',
    name: 'Ture 12/24 (Zi / Noapte)',
    shortName: 'Ture 12/24',
    description: 'Calcul suplimentare pe norma lunară, weekend cu spor (nu suplim.), fără scădere pauză 30m.',
    normalHoursLimit: 12,
    rules: {
      workProfile: 'shift_12_24',
      overtimeCalcMode: 'monthly',
      weekendIsOvertime: false,
      holidayIsOvertime: true,
      breakMinutes: 0,
      breakMode: 'none',
      deductBreakFromNight: false,
      overtimePayPercent: 175,
      overtimePayslipRatio: 1,
      nightBonusPercent: 25,
      weekendBonusPercent: 5,
      mealTicketRule: 'worked_days_capped',
      personalDeductionEnabled: true,
      shift12DayStart: '07:00',
      shift12DayEnd: '19:00',
      shift12NightStart: '19:00',
      shift12NightEnd: '07:00',
    },
  },
  standard_8h: {
    id: 'standard_8h',
    name: 'Program Standard L–V (8h)',
    shortName: 'Standard L–V',
    description: 'Normă 8h/zi L–V, suplimentare 175%, weekend suplimentar, fără scădere pauză.',
    normalHoursLimit: 8,
    rules: {
      workProfile: 'standard_8h',
      overtimeCalcMode: 'daily',
      weekendIsOvertime: true,
      holidayIsOvertime: true,
      breakMinutes: 0,
      breakMode: 'none',
      deductBreakFromNight: false,
      overtimePayPercent: 175,
      overtimePayslipRatio: 1,
      nightBonusPercent: 25,
      weekendBonusPercent: 0,
      mealTicketRule: 'weekdays_only',
      personalDeductionEnabled: true,
    },
  },
};

export const WORK_PROFILE_LIST: WorkProfilePreset[] = [
  WORK_PROFILE_PRESETS.factory_8h,
  WORK_PROFILE_PRESETS.shift_12_24,
  WORK_PROFILE_PRESETS.standard_8h,
];

/**
 * Rezolvă regulile complete ale programului de lucru.
 * Pentru datele salvate vechi (fără workProfile setat), revine implicit la `factory_8h`
 * pentru compatibilitate 100% cu datele existente.
 */
export function resolveWorkRules(settings?: Partial<AppSettings>): WorkScheduleRules {
  const baseProfile =
    settings?.workProfile && settings.workProfile !== 'custom'
      ? WORK_PROFILE_PRESETS[settings.workProfile].rules
      : WORK_PROFILE_PRESETS.factory_8h.rules;

  return {
    workProfile: settings?.workProfile ?? baseProfile.workProfile,
    overtimeCalcMode: settings?.overtimeCalcMode ?? baseProfile.overtimeCalcMode,
    weekendIsOvertime: settings?.weekendIsOvertime ?? baseProfile.weekendIsOvertime,
    holidayIsOvertime: settings?.holidayIsOvertime ?? baseProfile.holidayIsOvertime,
    breakMinutes: settings?.breakMinutes ?? baseProfile.breakMinutes,
    breakMode: settings?.breakMode ?? baseProfile.breakMode,
    deductBreakFromNight: settings?.deductBreakFromNight ?? baseProfile.deductBreakFromNight,
    overtimePayPercent: settings?.overtimePayPercent ?? baseProfile.overtimePayPercent,
    overtimePayslipRatio: settings?.overtimePayslipRatio ?? baseProfile.overtimePayslipRatio,
    nightBonusPercent: settings?.nightBonusPercent ?? baseProfile.nightBonusPercent,
    weekendBonusPercent: settings?.weekendBonusPercent ?? baseProfile.weekendBonusPercent,
    mealTicketRule: settings?.mealTicketRule ?? baseProfile.mealTicketRule,
    personalDeductionEnabled: settings?.personalDeductionEnabled ?? baseProfile.personalDeductionEnabled,
    shift12DayStart: settings?.shift12DayStart ?? baseProfile.shift12DayStart ?? '07:00',
    shift12DayEnd: settings?.shift12DayEnd ?? baseProfile.shift12DayEnd ?? '19:00',
    shift12NightStart: settings?.shift12NightStart ?? baseProfile.shift12NightStart ?? '19:00',
    shift12NightEnd: settings?.shift12NightEnd ?? baseProfile.shift12NightEnd ?? '07:00',
  };
}

export function applyWorkProfile(
  settings: AppSettings,
  profileId: Exclude<WorkProfileId, 'custom'>
): AppSettings {
  const preset = WORK_PROFILE_PRESETS[profileId];
  return {
    ...settings,
    normalHoursLimit: preset.normalHoursLimit,
    ...preset.rules,
  };
}

/**
 * Creează o sesiune dintr-o pereche HH:MM - HH:MM (gestionează automat trecerea peste miezul nopții).
 */
export function createCustomShiftSession(
  targetDate: Date,
  startHHMM: string,
  endHHMM: string
): WorkSession {
  const [sh, sm] = startHHMM.split(':').map((n) => parseInt(n, 10) || 0);
  const [eh, em] = endHHMM.split(':').map((n) => parseInt(n, 10) || 0);

  const start = new Date(targetDate);
  start.setHours(sh, sm, 0, 0);

  const end = new Date(targetDate);
  end.setHours(eh, em, 0, 0);

  if (end <= start) {
    end.setDate(end.getDate() + 1);
  }

  return { startTime: start, endTime: end };
}
