import React, { useRef, useState } from 'react';
import {
  Sun,
  Moon,
  DollarSign,
  RotateCw,
  User,
  Shield,
  Download,
  Upload,
  Bell,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
} from 'lucide-react';
import type { AppSettings, WorkProfileId, WorkSession } from '../types';
import { exportBackupToFile, parseBackupData } from '../utils/backupService';
import { WORK_PROFILE_LIST, applyWorkProfile, resolveWorkRules } from '../utils/workProfiles';

interface SettingsPageProps {
  settings: AppSettings;
  onSettingsChange: (newSettings: AppSettings) => void;
  workSessions?: WorkSession[];
  onSessionsChange?: (newSessions: WorkSession[]) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  onSettingsChange,
  workSessions = [],
  onSessionsChange,
}) => {
  const appVersion = "6.3.0";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupMessage, setBackupMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [showImportConfirm, setShowImportConfirm] = useState(false);
  const [pendingImportContent, setPendingImportContent] = useState<string | null>(null);
  const rules = resolveWorkRules(settings);

  const handleSelectProfile = (profileId: Exclude<WorkProfileId, 'custom'>) => {
    onSettingsChange(applyWorkProfile(settings, profileId));
  };

  return (
    <div className="space-y-4 animate-fade-in px-4 pb-[104px]">
      {/* Clean Minimal Header */}
      <header className="pt-4 header-safe-top pb-1">
        <h1 className="text-xl sm:text-2xl font-bold text-[var(--nm-text)] tracking-tight">
          Setări
        </h1>
        <p className="text-xs font-medium text-[var(--nm-text-muted)] mt-0.5">
          Aspect, salarizare și date de backup
        </p>
      </header>

      {/* 1. CONFIGURARE ASPECT (THEME) */}
      <div className="nm-card p-5">
        <div className="flex justify-between items-center gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl nm-inset flex items-center justify-center text-amber-500">
              {settings.theme === 'dark' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[var(--nm-text)]">Aspect</h3>
              <p className="text-xs text-[var(--nm-text-muted)]">
                {settings.theme === 'dark' ? 'Mod întunecat' : 'Mod luminos'}
              </p>
            </div>
          </div>

          <div className="nm-inset p-1 flex items-center">
            <button
              onClick={() => onSettingsChange({ ...settings, theme: 'light' })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                settings.theme === 'light'
                  ? 'bg-[var(--nm-surface)] text-[var(--nm-text)] shadow-sm'
                  : 'text-[var(--nm-text-muted)] hover:text-[var(--nm-text)]'
              }`}
            >
              <Sun size={13} />
              <span>Light</span>
            </button>
            <button
              onClick={() => onSettingsChange({ ...settings, theme: 'dark' })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                settings.theme === 'dark'
                  ? 'bg-[var(--nm-surface)] text-[var(--nm-text)] shadow-sm'
                  : 'text-[var(--nm-text-muted)] hover:text-[var(--nm-text)]'
              }`}
            >
              <Moon size={13} />
              <span>Dark</span>
            </button>
          </div>
        </div>
      </div>

      {/* 1.5 REGIM DE LUCRU & REGULI CALCUL */}
      <div className="nm-card p-5 space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-[var(--nm-border)]">
          <div className="w-10 h-10 rounded-xl nm-inset flex items-center justify-center text-blue-600 dark:text-blue-400">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--nm-text)]">Regim de lucru & Reguli calcul</h3>
            <p className="text-xs text-[var(--nm-text-muted)]">Alege un profil sau ajustează regulile firmei tale</p>
          </div>
        </div>

        {/* 3 Profile Predefinite */}
        <div className="grid grid-cols-3 gap-2">
          {WORK_PROFILE_LIST.map((preset) => {
            const isActive = rules.workProfile === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectProfile(preset.id)}
                className={`p-2.5 rounded-xl text-center text-xs font-semibold border transition-colors ${
                  isActive
                    ? 'bg-[var(--nm-accent-soft)] border-[var(--nm-accent)] text-[var(--nm-accent)]'
                    : 'nm-btn border-[var(--nm-border)] text-[var(--nm-text)]'
                }`}
              >
                {preset.shortName}
              </button>
            );
          })}
        </div>

        {/* Mod calcul suplimentare: Zilnic vs Lunar (12/24) */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[var(--nm-text-muted)] block">
            Calcul ore suplimentare
          </span>
          <div className="nm-inset p-1 grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => onSettingsChange({ ...settings, workProfile: 'custom', overtimeCalcMode: 'daily' })}
              className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                rules.overtimeCalcMode === 'daily'
                  ? 'bg-[var(--nm-surface)] text-[var(--nm-text)] shadow-sm'
                  : 'text-[var(--nm-text-muted)]'
              }`}
            >
              Zilnic (&gt;8h/zi)
            </button>
            <button
              type="button"
              onClick={() => onSettingsChange({ ...settings, workProfile: 'custom', overtimeCalcMode: 'monthly' })}
              className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                rules.overtimeCalcMode === 'monthly'
                  ? 'bg-[var(--nm-surface)] text-[var(--nm-text)] shadow-sm'
                  : 'text-[var(--nm-text-muted)]'
              }`}
            >
              Lunar (12/24)
            </button>
          </div>
        </div>

        {/* Procent suplimentare */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--nm-text-muted)]">Plată ore suplimentare</span>
            <div className="flex gap-1.5">
              {[
                { label: '100% (1:2)', pay: 200, ratio: 0.5 },
                { label: '175%', pay: 175, ratio: 1 },
                { label: '200%', pay: 200, ratio: 1 },
              ].map((opt) => {
                const active = rules.overtimePayPercent === opt.pay && rules.overtimePayslipRatio === opt.ratio;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() =>
                      onSettingsChange({
                        ...settings,
                        workProfile: 'custom',
                        overtimePayPercent: opt.pay,
                        overtimePayslipRatio: opt.ratio,
                      })
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                      active
                        ? 'bg-[var(--nm-accent-soft)] border-[var(--nm-accent)] text-[var(--nm-accent)]'
                        : 'nm-btn border-[var(--nm-border)] text-[var(--nm-text-muted)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="text-xs font-medium text-[var(--nm-text-muted)] block mb-1">
                Spor noapte (%)
              </label>
              <input
                type="number"
                value={rules.nightBonusPercent === 0 ? '' : rules.nightBonusPercent}
                placeholder="25"
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    workProfile: 'custom',
                    nightBonusPercent: e.target.value === '' ? 0 : Math.max(0, parseFloat(e.target.value) || 0),
                  })
                }
                className="w-full nm-inset px-3 py-2 text-sm font-semibold tabular-nums text-[var(--nm-text)]"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--nm-text-muted)] block mb-1">
                Spor weekend (%)
              </label>
              <input
                type="number"
                value={rules.weekendBonusPercent === 0 ? '' : rules.weekendBonusPercent}
                placeholder="0"
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    workProfile: 'custom',
                    weekendBonusPercent: e.target.value === '' ? 0 : Math.max(0, parseFloat(e.target.value) || 0),
                  })
                }
                className="w-full nm-inset px-3 py-2 text-sm font-semibold tabular-nums text-[var(--nm-text)]"
              />
            </div>
          </div>
        </div>

        {/* Pauză de masă */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[var(--nm-text-muted)] block">
            Pauză de masă scăzută din pontaj
          </span>
          <div className="nm-inset p-1 grid grid-cols-3 gap-1">
            {[
              { id: 'none' as const, label: 'Fără (0m)', mins: 0 },
              { id: 'overtime_only' as const, label: '30m suplim.', mins: 30 },
              { id: 'total' as const, label: '30m total', mins: 30 },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onSettingsChange({
                    ...settings,
                    workProfile: 'custom',
                    breakMode: opt.id,
                    breakMinutes: opt.mins,
                    deductBreakFromNight: opt.id === 'none' ? false : rules.deductBreakFromNight,
                  })
                }
                className={`py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  rules.breakMode === opt.id
                    ? 'bg-[var(--nm-surface)] text-[var(--nm-text)] shadow-sm'
                    : 'text-[var(--nm-text-muted)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tichete masă */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[var(--nm-text-muted)] block">
            Acordare tichete de masă
          </span>
          <div className="nm-inset p-1 grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => onSettingsChange({ ...settings, workProfile: 'custom', mealTicketRule: 'weekdays_only' })}
              className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                rules.mealTicketRule === 'weekdays_only'
                  ? 'bg-[var(--nm-surface)] text-[var(--nm-text)] shadow-sm'
                  : 'text-[var(--nm-text-muted)]'
              }`}
            >
              Doar L–V
            </button>
            <button
              type="button"
              onClick={() => onSettingsChange({ ...settings, workProfile: 'custom', mealTicketRule: 'worked_days_capped' })}
              className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                rules.mealTicketRule === 'worked_days_capped'
                  ? 'bg-[var(--nm-surface)] text-[var(--nm-text)] shadow-sm'
                  : 'text-[var(--nm-text-muted)]'
              }`}
            >
              Orice tură (plafonat)
            </button>
          </div>
        </div>

        {/* Ore ture 12/24 */}
        {rules.overtimeCalcMode === 'monthly' && (
          <div className="pt-2 border-t border-[var(--nm-border)] space-y-2">
            <span className="text-xs font-medium text-[var(--nm-text-muted)] block">
              Ore predefinite ture 12/24
            </span>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-[var(--nm-text-muted)]">Tură Zi</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="time"
                    value={rules.shift12DayStart || '07:00'}
                    onChange={(e) => onSettingsChange({ ...settings, shift12DayStart: e.target.value })}
                    className="w-full nm-inset px-2 py-1.5 text-xs font-semibold tabular-nums text-[var(--nm-text)]"
                  />
                  <span>–</span>
                  <input
                    type="time"
                    value={rules.shift12DayEnd || '19:00'}
                    onChange={(e) => onSettingsChange({ ...settings, shift12DayEnd: e.target.value })}
                    className="w-full nm-inset px-2 py-1.5 text-xs font-semibold tabular-nums text-[var(--nm-text)]"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-[var(--nm-text-muted)]">Tură Noapte</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="time"
                    value={rules.shift12NightStart || '19:00'}
                    onChange={(e) => onSettingsChange({ ...settings, shift12NightStart: e.target.value })}
                    className="w-full nm-inset px-2 py-1.5 text-xs font-semibold tabular-nums text-[var(--nm-text)]"
                  />
                  <span>–</span>
                  <input
                    type="time"
                    value={rules.shift12NightEnd || '07:00'}
                    onChange={(e) => onSettingsChange({ ...settings, shift12NightEnd: e.target.value })}
                    className="w-full nm-inset px-2 py-1.5 text-xs font-semibold tabular-nums text-[var(--nm-text)]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Switch-uri compacte */}
        <div className="space-y-2.5 pt-2 border-t border-[var(--nm-border)] text-xs">
          {[
            {
              label: 'Weekend = ore suplimentare',
              value: rules.weekendIsOvertime,
              onToggle: () => onSettingsChange({ ...settings, workProfile: 'custom', weekendIsOvertime: !rules.weekendIsOvertime }),
            },
            {
              label: 'Scade pauza din orele de noapte',
              value: rules.deductBreakFromNight,
              onToggle: () => onSettingsChange({ ...settings, workProfile: 'custom', deductBreakFromNight: !rules.deductBreakFromNight }),
            },
            {
              label: 'Deducere personală RO automată (brut ≤ 6.050 lei)',
              value: rules.personalDeductionEnabled,
              onToggle: () => onSettingsChange({ ...settings, workProfile: 'custom', personalDeductionEnabled: !rules.personalDeductionEnabled }),
            },
          ].map((item) => (
            <div key={item.label} className="flex items-center justify-between gap-3">
              <span className="font-medium text-[var(--nm-text)]">{item.label}</span>
              <button
                type="button"
                role="switch"
                aria-checked={item.value}
                onClick={item.onToggle}
                className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 ${
                  item.value ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform duration-200 ${
                    item.value ? 'translate-x-[22px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 2. CONFIGURARE SALARIZARE & TICHETE */}
      <div className="nm-card p-6 space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-[var(--nm-border)]">
          <div className="p-3 rounded-2xl nm-inset text-emerald-500 shadow-inner">
            <DollarSign className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-black text-[var(--nm-text)]">Salariu & Beneficii</h3>
            <p className="text-xs text-[var(--nm-text-muted)]">Valori de referință pentru calculul de lichidare</p>
          </div>
        </div>

        <div className="space-y-3.5">
          {/* Salariu Net de Bază */}
          <div>
            <label className="text-xs font-black text-[var(--nm-text-muted)] uppercase tracking-wider block mb-1">
              Salariu Net de Bază (RON)
            </label>
            <div className="relative">
              <input
                type="number"
                value={settings.monthlySalary === 0 ? '' : (settings.monthlySalary ?? '')}
                onChange={(e) => onSettingsChange({ ...settings, monthlySalary: e.target.value === '' ? 0 : Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-full nm-inset rounded-2xl px-4 py-3.5 text-[var(--nm-text)] font-mono font-bold focus:outline-none transition-all"
                placeholder="4200"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-black text-[var(--nm-text-muted)]">RON</span>
            </div>
          </div>

          {/* Salariu Brut de Încadrare */}
          <div>
            <label className="text-xs font-black text-[var(--nm-text-muted)] uppercase tracking-wider block mb-1">
              Salariu Brut de Încadrare (RON)
            </label>
            <div className="relative">
              <input
                type="number"
                value={settings.grossSalary === 0 ? '' : (settings.grossSalary ?? '')}
                onChange={(e) => onSettingsChange({ ...settings, grossSalary: e.target.value === '' ? 0 : Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-full nm-inset rounded-2xl px-4 py-3.5 text-[var(--nm-text)] font-mono font-bold focus:outline-none transition-all"
                placeholder="7180"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-black text-[var(--nm-text-muted)]">RON</span>
            </div>
          </div>

          {/* Valoare Bon Masă */}
          <div>
            <label className="text-xs font-black text-[var(--nm-text-muted)] uppercase tracking-wider block mb-1">
              Valoare Bon Masă (RON / Zi)
            </label>
            <div className="relative">
              <input
                type="number"
                value={settings.mealTicketValue === 0 ? '' : (settings.mealTicketValue ?? '')}
                onChange={(e) => onSettingsChange({ ...settings, mealTicketValue: e.target.value === '' ? 0 : Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-full nm-inset rounded-2xl px-4 py-3.5 text-[var(--nm-text)] font-mono font-bold focus:outline-none transition-all"
                placeholder="22"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-black text-[var(--nm-text-muted)]">RON</span>
            </div>
          </div>

          {/* Avans Standard */}
          <div>
            <label className="text-xs font-black text-[var(--nm-text-muted)] uppercase tracking-wider block mb-1">
              Avans Lunar Standard (RON)
            </label>
            <div className="relative">
              <input
                type="number"
                value={settings.standardAdvance === 0 ? '' : (settings.standardAdvance ?? '')}
                onChange={(e) => onSettingsChange({ ...settings, standardAdvance: e.target.value === '' ? 0 : Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-full nm-inset rounded-2xl px-4 py-3.5 text-[var(--nm-text)] font-mono font-bold focus:outline-none transition-all"
                placeholder="1500"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-black text-[var(--nm-text-muted)]">RON</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. DATE IDENTIFICARE SALARIAT & RAPORTARE OFICIALĂ */}
      <div className="nm-card p-6 space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-[var(--nm-border)]">
          <div className="p-3 rounded-2xl nm-inset text-blue-500 shadow-inner">
            <User className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-black text-[var(--nm-text)]">Date Salariat & Pontaj Oficial</h3>
            <p className="text-xs text-[var(--nm-text-muted)]">Informații afișate în rapoartele PDF și Excel</p>
          </div>
        </div>

        <div className="space-y-3.5">
          {/* Nume și Prenume */}
          <div>
            <label className="text-xs font-black text-[var(--nm-text-muted)] uppercase tracking-wider block mb-1">
              Nume și Prenume
            </label>
            <input
              type="text"
              value={settings.userName || ''}
              onChange={(e) => onSettingsChange({ ...settings, userName: e.target.value })}
              className="w-full nm-inset rounded-2xl px-4 py-3 text-[var(--nm-text)] font-bold text-sm focus:outline-none transition-all"
              placeholder="ex: Ion Popescu"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Marcă Angajat */}
            <div>
              <label className="text-xs font-black text-[var(--nm-text-muted)] uppercase tracking-wider block mb-1">
                Marcă Angajat
              </label>
              <input
                type="text"
                value={settings.employeeId || ''}
                onChange={(e) => onSettingsChange({ ...settings, employeeId: e.target.value })}
                className="w-full nm-inset rounded-2xl px-4 py-3 text-[var(--nm-text)] font-bold text-sm focus:outline-none transition-all"
                placeholder="ex: 1234"
              />
            </div>

            {/* Funcție */}
            <div>
              <label className="text-xs font-black text-[var(--nm-text-muted)] uppercase tracking-wider block mb-1">
                Funcție / Calificare
              </label>
              <input
                type="text"
                value={settings.jobTitle || ''}
                onChange={(e) => onSettingsChange({ ...settings, jobTitle: e.target.value })}
                className="w-full nm-inset rounded-2xl px-4 py-3 text-[var(--nm-text)] font-bold text-sm focus:outline-none transition-all"
                placeholder="ex: Operator / Tehnician"
              />
            </div>
          </div>

          {/* Companie */}
          <div>
            <label className="text-xs font-black text-[var(--nm-text-muted)] uppercase tracking-wider block mb-1">
              Companie / Angajator
            </label>
            <input
              type="text"
              value={settings.companyName || ''}
              onChange={(e) => onSettingsChange({ ...settings, companyName: e.target.value })}
              className="w-full nm-inset rounded-2xl px-4 py-3 text-[var(--nm-text)] font-bold text-sm focus:outline-none transition-all"
              placeholder="ex: Numele companiei"
            />
          </div>

          {/* Departament */}
          <div>
            <label className="text-xs font-black text-[var(--nm-text-muted)] uppercase tracking-wider block mb-1">
              Departament / Secție
            </label>
            <input
              type="text"
              value={settings.department || ''}
              onChange={(e) => onSettingsChange({ ...settings, department: e.target.value })}
              className="w-full nm-inset rounded-2xl px-4 py-3 text-[var(--nm-text)] font-bold text-sm focus:outline-none transition-all"
              placeholder="ex: Departament"
            />
          </div>
        </div>
      </div>

      {/* 4. ALERTE INTELIGENTE & NOTIFICĂRI DE TURĂ */}
      <div className="nm-card p-6 space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-[var(--nm-border)]">
          <div className="p-3 rounded-2xl nm-inset text-indigo-500 shadow-inner">
            <Bell className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-black text-[var(--nm-text)]">Alerte Inteligente de Tură</h3>
            <p className="text-xs text-[var(--nm-text-muted)]">Notificări automate la 8 ore și 12 ore de lucru</p>
          </div>
        </div>

        <div className="flex items-center justify-between p-4 nm-inset rounded-2xl">
          <div className="pr-4">
            <span className="text-sm font-black text-[var(--nm-text)] block">
              Avertizări depășire normă & tură lungă
            </span>
            <p className="text-xs text-[var(--nm-text-muted)] mt-1">
              Notificare când completezi norma de 8 ore (încep orele suplimentare) și memento de siguranță dacă pontajul depășește 12 ore.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.smartAlertsEnabled ?? true}
            aria-label="Activează alertele inteligente la 8 și 12 ore"
            onClick={() => onSettingsChange({ ...settings, smartAlertsEnabled: !(settings.smartAlertsEnabled ?? true) })}
            className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 ${
              (settings.smartAlertsEnabled ?? true) ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span className={`block w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform duration-200 ${
              (settings.smartAlertsEnabled ?? true) ? 'translate-x-[22px]' : 'translate-x-[2px]'
            }`} />
          </button>
        </div>
      </div>

      {/* 5. SIGURANȚĂ DATE & BACKUP */}
      <div className="nm-card p-6 space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-[var(--nm-border)]">
          <div className="p-3 rounded-2xl nm-inset text-emerald-500 shadow-inner">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-black text-[var(--nm-text)]">Siguranță Date & Backup</h3>
            <p className="text-xs text-[var(--nm-text-muted)]">
              {workSessions.length} sesiuni salvate local în telefon
            </p>
          </div>
        </div>

        {backupMessage && (
          <div className={`p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2 ${
            backupMessage.type === 'success'
              ? 'nm-inset text-emerald-600 dark:text-emerald-400'
              : 'nm-inset text-rose-600 dark:text-rose-400'
          }`}>
            {backupMessage.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            <span>{backupMessage.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {/* Export */}
          <button
            onClick={() => {
              try {
                exportBackupToFile(workSessions, settings);
                setBackupMessage({
                  text: `Backup generat cu succes! Fișierul conține ${workSessions.length} sesiuni și toate setările.`,
                  type: 'success',
                });
                setTimeout(() => setBackupMessage(null), 5000);
              } catch (err) {
                setBackupMessage({
                  text: 'Eroare la generarea fișierului de backup.',
                  type: 'error',
                });
              }
            }}
            className="nm-btn !p-3.5 !rounded-2xl text-blue-500 font-black text-xs flex items-center justify-center gap-2 active:scale-95"
          >
            <Download size={16} />
            <span>Exportă Backup (JSON)</span>
          </button>

          {/* Import */}
          <div>
            <input
              type="file"
              ref={fileInputRef}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = (event) => {
                  const content = event.target?.result as string;
                  if (content) {
                    setPendingImportContent(content);
                    setShowImportConfirm(true);
                  }
                };
                reader.readAsText(file);
                e.target.value = '';
              }}
              accept=".json"
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full nm-btn !p-3.5 !rounded-2xl text-emerald-500 font-black text-xs flex items-center justify-center gap-2 active:scale-95"
            >
              <Upload size={16} />
              <span>Restaurează din Backup</span>
            </button>
          </div>
        </div>

        {/* Modal Confirmare Import */}
        {showImportConfirm && (
          <div className="nm-card p-4 border-l-4 border-l-amber-500 space-y-3 animate-fade-in">
            <div className="flex items-center gap-2 text-amber-500 font-black text-xs">
              <AlertTriangle size={16} />
              <span>Cum dorești să aplici restaurarea datelor?</span>
            </div>
            <p className="text-[11px] text-[var(--nm-text-muted)]">
              Poți îmbina datele din backup cu cele existente (fără duplicate) sau poți înlocui complet istoricul actual.
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (!pendingImportContent) return;
                  const result = parseBackupData(pendingImportContent, workSessions, 'merge');
                  if (result.success && result.sessions) {
                    if (onSessionsChange) onSessionsChange(result.sessions);
                    if (result.settings) onSettingsChange({ ...settings, ...result.settings });
                    setBackupMessage({
                      text: `${result.message} (Îmbinare fără duplicate).`,
                      type: 'success',
                    });
                  } else {
                    setBackupMessage({
                      text: result.message || 'Format de backup invalid.',
                      type: 'error',
                    });
                  }
                  setShowImportConfirm(false);
                  setPendingImportContent(null);
                  setTimeout(() => setBackupMessage(null), 6000);
                }}
                className="flex-1 py-2.5 px-3 nm-power-btn-start text-white font-black rounded-xl text-xs active:scale-95"
              >
                Îmbină datele
              </button>
              <button
                onClick={() => {
                  if (!pendingImportContent) return;
                  const result = parseBackupData(pendingImportContent, workSessions, 'replace');
                  if (result.success && result.sessions) {
                    if (onSessionsChange) onSessionsChange(result.sessions);
                    if (result.settings) onSettingsChange({ ...settings, ...result.settings });
                    setBackupMessage({
                      text: `${result.message} (Înlocuire completă).`,
                      type: 'success',
                    });
                  } else {
                    setBackupMessage({
                      text: result.message || 'Format de backup invalid.',
                      type: 'error',
                    });
                  }
                  setShowImportConfirm(false);
                  setPendingImportContent(null);
                  setTimeout(() => setBackupMessage(null), 6000);
                }}
                className="flex-1 py-2.5 px-3 nm-power-btn-stop text-white font-black rounded-xl text-xs active:scale-95"
              >
                Înlocuiește tot
              </button>
              <button
                onClick={() => {
                  setShowImportConfirm(false);
                  setPendingImportContent(null);
                }}
                className="py-2.5 px-3 nm-btn text-[var(--nm-text-muted)] font-black rounded-xl text-xs"
              >
                Anulează
              </button>
            </div>
          </div>
        )}
      </div>

      {/* RESET / REFRESH APP BUTTON */}
      <div className="pt-2">
        <button
          onClick={() => {
            if ('caches' in window) {
              caches.keys().then(names => names.forEach(n => caches.delete(n)));
            }
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(r => r.unregister()));
            }
            window.location.reload();
          }}
          className="w-full nm-btn !py-4 !px-4 !rounded-2xl flex items-center justify-center gap-2 text-sm font-bold text-[var(--nm-text)] active:scale-98"
        >
          <RotateCw size={16} />
          <span>Reîmprospătează Aplicația & Curăță Cache</span>
        </button>
      </div>

      {/* VERSION FOOTER */}
      <div className="text-center py-4">
        <div className="nm-inset-sm px-4 py-1.5 inline-block rounded-xl">
          <p className="text-xs text-[var(--nm-text-muted)] font-mono font-bold">
            Pontaj & Calculator v{appVersion} • {settings.userName || 'Florin'}
          </p>
        </div>
      </div>
    </div>
  );
};