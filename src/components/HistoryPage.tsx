import React, { useMemo, useState, useEffect } from "react";
import type { WorkSession, AppSettings, SpecialDay, SpecialDayType } from "../types";
import {
  BookOpen,
  Clock,
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  X,
  Plus,
  Trash2,
  Pencil,
  FileSpreadsheet,
  Zap,
  Check,
} from "lucide-react";
import {
  calculateDailyBreakdown,
  calculateEffectiveHourlyRate,
  calculateSalary,
  calculateDurationWithBreak,
  hasSessionOverlap,
} from "../utils/timeRounding";
import { getLocalISODate, isWeekendOrHoliday, parseLocalISODate } from '../utils/dateUtils';
import { MonthlyReportModal } from "./MonthlyReportModal";
import { Shift2Modal } from "./Shift2Modal";
import { SHIFT_PRESETS, createSessionFromPreset, ShiftPreset } from "../utils/shiftPresets";

interface HistoryPageProps {
  workSessions: WorkSession[];
  settings: AppSettings;
  todaySessions: WorkSession[];
  formatHoursMinutes: (hours: number) => string;
  onDeleteSession: (identifier: string | number) => void;
  onAddSession: (session: WorkSession) => void;
  onUpdateSession?: (identifier: string | number, start: Date, end: Date) => void;
  onSettingsChange: (settings: AppSettings) => void;
  addNotification?: (message: string) => void;
}
interface DaySummary {
  date: string;
  sessions: (WorkSession & { originalIndex: number })[];
  totalHours: number;
  normalHours: number;
  overtimeHours: number;
  dailyPay: number;
}

const formatTime = (date: Date) => {
  return date.toLocaleTimeString("ro-RO", {
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getMonthName = (date: Date) => {
  return date.toLocaleDateString("ro-RO", { month: "long", year: "numeric" });
};

const areDatesEqual = (d1: Date | null, d2: Date | null) => {
  if (!d1 || !d2) return false;
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
};

export const HistoryPage: React.FC<HistoryPageProps> = ({
  workSessions,
  settings,
  formatHoursMinutes,
  onDeleteSession,
  onAddSession,
  onUpdateSession,
  onSettingsChange,
}) => {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  // Filter States
  const [filterStartDate] = useState("");
  const [filterEndDate] = useState("");
  const [filterType] = useState<"all" | "normal" | "overtime">(
    "all"
  );

  // Manual Entry / Edit Modal States
  const [showAddModal, setShowAddModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showShift2Modal, setShowShift2Modal] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | number | null>(null);
  const [startHour, setStartHour] = useState("06");
  const [startMinute, setStartMinute] = useState("30");
  const [endHour, setEndHour] = useState("15");
  const [endMinute, setEndMinute] = useState("00");
  const [errorMessage, setErrorMessage] = useState("");
  const [actionNotice, setActionNotice] = useState<{ text: string; type: 'success' | 'warning' } | null>(null);
  const [pendingDeleteSession, setPendingDeleteSession] = useState<{ id: string | number; label: string } | null>(null);

  const showNotice = (text: string, type: 'success' | 'warning' = 'success') => {
    setActionNotice({ text, type });
    setTimeout(() => setActionNotice(null), 4000);
  };

  // Special Days Map
  const specialDaysMap = useMemo(() => {
    const map = new Map<string, SpecialDay>();
    (settings.specialDays || []).forEach(sd => {
      map.set(sd.date, sd);
    });
    return map;
  }, [settings.specialDays]);

  const selectedDateKey = selectedDate ? getLocalISODate(selectedDate) : null;
  const selectedSpecialDay = selectedDateKey ? specialDaysMap.get(selectedDateKey) : null;

  const handleToggleSpecialDay = (type: SpecialDayType) => {
    if (!selectedDate || !selectedDateKey) return;
    const currentList = settings.specialDays || [];
    const exists = currentList.find(sd => sd.date === selectedDateKey);

    let updatedList: SpecialDay[];
    if (exists && exists.type === type) {
      updatedList = currentList.filter(sd => sd.date !== selectedDateKey);
    } else {
      if (isWeekendOrHoliday(selectedDate, settings.legalHolidays || [])) {
        showNotice("CO, CM și Recuperarea se marchează doar pe zile lucrătoare (L–V, fără sărbători).", 'warning');
        return;
      }
      updatedList = currentList.filter(sd => sd.date !== selectedDateKey).concat({
        date: selectedDateKey,
        type,
      });
    }

    onSettingsChange({
      ...settings,
      specialDays: updatedList,
    });
  };

  const handleApplyPreset = (preset: ShiftPreset) => {
    if (!selectedDate) return;
    const session = createSessionFromPreset(preset, selectedDate);
    if (hasSessionOverlap(session, workSessions)) {
      showNotice("Există deja o sesiune care se suprapune cu acest schimb!", 'warning');
      return;
    }
    onAddSession(session);
    showNotice(`${preset.name} a fost adăugat în pontaj.`, 'success');
  };

  // Reset selected date if it falls out of filter (optional, but good UX)
  useEffect(() => {
    setSelectedDate(null);
  }, [filterStartDate, filterEndDate, filterType]);

  // 1. Process all data into a Map with Filtering applied
  const sessionsByDate = useMemo(() => {
    const map = new Map<string, DaySummary>();

    // Helper to get consistent date key (YYYY-MM-DD)
    const getDateKey = (d: Date) => {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(d.getDate()).padStart(2, "0")}`;
    };

    // Pre-calculate date objects for range filtering to avoid doing it inside the loop
    const startFilter = filterStartDate ? new Date(filterStartDate) : null;
    if (startFilter) startFilter.setHours(0, 0, 0, 0);

    const endFilter = filterEndDate ? new Date(filterEndDate) : null;
    if (endFilter) endFilter.setHours(23, 59, 59, 999);

    workSessions.forEach((session, index) => {
      const sStart = new Date(session.startTime);
      const sEnd = new Date(session.endTime);

      // --- DATE RANGE FILTER ---
      if (startFilter && sStart < startFilter) return;
      if (endFilter && sStart > endFilter) return;

      const key = getDateKey(sStart);

      if (!map.has(key)) {
        map.set(key, {
          // Use local ISO date string instead of UTC-shifted toISOString()
          date: getLocalISODate(sStart),
          sessions: [],
          totalHours: 0,
          normalHours: 0,
          overtimeHours: 0,
          dailyPay: 0,
        });
      }
      // Attach original index and session details
      map.get(key)!.sessions.push({
        ...session,
        startTime: sStart,
        endTime: sEnd,
        originalIndex: index,
      });
    });

    // Calculate totals and Apply Type Filter
    const filteredMap = new Map<string, DaySummary>();

    // Calculate effective hourly rate (supports gross/net via taxRatePercent)
    const effectiveRate = calculateEffectiveHourlyRate(
      settings.salaryMode,
      settings.monthlySalary,
      settings.workingDaysPerMonth,
      settings.hourlyRate,
      settings.salaryIsGross ?? true,
      settings.taxRatePercent ?? 0
    );

    map.forEach((summary, key) => {
      const localDate = parseLocalISODate(summary.date);
      const breakdown = calculateDailyBreakdown(
        summary.sessions,
        localDate,
        settings.normalHoursLimit,
        settings.hasNoLimit,
        settings.legalHolidays || []
      );

      summary.normalHours = breakdown.normalHours;
      summary.overtimeHours = breakdown.overtimeHours;
      summary.totalHours = breakdown.totalHours;

      if (breakdown.isWeekend || breakdown.isHoliday) {
        const salaryCalc = calculateSalary(0, summary.overtimeHours, effectiveRate, settings.overtimeMultiplier ?? 1);
        summary.dailyPay = salaryCalc.totalPay;
      } else if (settings.hasNoLimit) {
        summary.dailyPay = summary.totalHours * effectiveRate;
      } else {
        const salaryCalc = calculateSalary(
          summary.normalHours,
          summary.overtimeHours,
          effectiveRate,
          settings.overtimeMultiplier ?? 1
        );
        summary.dailyPay = salaryCalc.totalPay;
      }

      summary.sessions.sort(
        (a, b) =>
          new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
      );

      // --- TYPE FILTER ---
      let includeDay = true;
      if (!settings.hasNoLimit) {
        // Only apply these filters if limits exist
        if (filterType === "overtime" && summary.overtimeHours <= 0)
          includeDay = false;
        if (filterType === "normal" && summary.normalHours <= 0)
          includeDay = false;
      }

      if (includeDay) {
        filteredMap.set(key, summary);
      }
    });

    return filteredMap;
  }, [workSessions, settings, filterStartDate, filterEndDate, filterType]);

  // Grand totals (Calculated from filtered sessions)
  const grandTotals = useMemo(() => {
    let t = 0,
      n = 0,
      o = 0,
      p = 0;
    sessionsByDate.forEach((day) => {
      t += day.totalHours;
      n += day.normalHours;
      o += day.overtimeHours;
      p += day.dailyPay;
    });
    return { total: t, normal: n, overtime: o, pay: p };
  }, [sessionsByDate]);

  // Calendar Logic
  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    let startDay = new Date(year, month, 1).getDay();
    startDay = startDay === 0 ? 6 : startDay - 1;

    const days = [];
    for (let i = 0; i < startDay; i++) {
      days.push(null);
    }
    for (let i = 1; i <= daysInMonth; i++) {
      days.push(new Date(year, month, i));
    }
    return days;
  }, [currentMonth]);

  const handlePrevMonth = () => {
    setCurrentMonth(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
    );
  };

  const handleNextMonth = () => {
    setCurrentMonth(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
    );
  };

  const hasActiveFilters =
    filterStartDate || filterEndDate || filterType !== "all";

  const getDateKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;

  const selectedDaySummary = selectedDate
    ? sessionsByDate.get(getDateKey(selectedDate))
    : null;
  const weekDays = ["L", "M", "M", "J", "V", "S", "D"];





  const handleOpenEditModal = (session: WorkSession & { originalIndex: number }) => {
    const sStart = new Date(session.startTime);
    const sEnd = new Date(session.endTime);
    const roundTo5Min = (d: Date) => {
      const totalMin = Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5;
      return {
        hour: String(Math.floor(totalMin / 60) % 24).padStart(2, "0"),
        minute: String(totalMin % 60).padStart(2, "0"),
      };
    };
    const rStart = roundTo5Min(sStart);
    const rEnd = roundTo5Min(sEnd);
    setSelectedDate(sStart);
    setEditingSessionId(session.id || session.originalIndex);
    setStartHour(rStart.hour);
    setStartMinute(rStart.minute);
    setEndHour(rEnd.hour);
    setEndMinute(rEnd.minute);
    setErrorMessage("");
    setShowAddModal(true);
  };

  const handleSaveManualSession = () => {
    setErrorMessage("");
    if (!selectedDate) return;

    const startH = parseInt(startHour);
    const startM = parseInt(startMinute);
    const endH = parseInt(endHour);
    const endM = parseInt(endMinute);

    // Create base dates using selectedDate
    const start = new Date(selectedDate);
    start.setHours(startH, startM, 0, 0);

    let end = new Date(selectedDate);
    end.setHours(endH, endM, 0, 0);

    // Handle overnight shifts (end time is next day)
    if (end < start) {
      end.setDate(end.getDate() + 1);
    }

    const finalStart = start;
    const finalEnd = end;

    if (finalEnd <= finalStart) {
      setErrorMessage("Ora de sfârșit trebuie să fie după ora de început.");
      return;
    }

    // Validare anti-suprapunere (ignoring currently edited session)
    if (hasSessionOverlap({ startTime: finalStart, endTime: finalEnd }, workSessions, editingSessionId)) {
      setErrorMessage("Sesiunea se suprapune cu o altă sesiune de lucru deja înregistrată!");
      return;
    }

    if (editingSessionId !== null && onUpdateSession) {
      onUpdateSession(editingSessionId, finalStart, finalEnd);
    } else {
      onAddSession({
        startTime: finalStart,
        endTime: finalEnd,
      });
    }

    // Reset and close
    setShowAddModal(false);
    setEditingSessionId(null);
  };

  // Helper to preview duration
  const getPreviewDuration = () => {
    const startH = parseInt(startHour);
    const startM = parseInt(startMinute);
    const endH = parseInt(endHour);
    const endM = parseInt(endMinute);

    let minutes = (endH * 60 + endM) - (startH * 60 + startM);
    // If negative, it means overnight (add 24h)
    if (minutes < 0) minutes += 24 * 60;

    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return { h, m, isOvernight: (endH * 60 + endM) < (startH * 60 + startM) };
  };

  const preview = getPreviewDuration();

  return (
    <div className="space-y-4 animate-fade-in pb-[125px]">
      {/* HEADER */}
      <header className="px-6 pt-16 sm:pt-20 header-safe-top pb-6 mb-4 relative nm-card !rounded-t-none !rounded-b-[32px] border-t-0 -mx-4 z-20">
        <h1 className="text-3xl font-black mb-1 tracking-tight text-[var(--nm-text)]">
          Istoric
        </h1>
        <div className="nm-inset px-3 py-1 mt-2 inline-flex items-center gap-2">
          <span className="nm-led nm-led-indigo"></span>
          <p className="text-xs font-bold text-[var(--nm-text-muted)]">
            {settings.userName || 'Florin'}, O zi bună începe cu o cafea și un plan bun. 📝
          </p>
        </div>
      </header>

      {/* 1. Grand Summary Card (Neo-Skeuomorphic Deck) */}
      <div className="nm-card p-6 mx-2 mb-4 relative overflow-hidden transition-all duration-300 z-20">
        <div className="flex items-center justify-between mb-4 relative z-10">
          <div className="flex items-center gap-3">
            <div className="nm-inset w-11 h-11 rounded-2xl flex items-center justify-center text-sky-600 dark:text-sky-400">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="nm-inset-sm px-2.5 py-0.5 inline-block text-[10px] font-black uppercase tracking-wider text-sky-600 dark:text-sky-400 mb-0.5">
                Pontaj Fabrică
              </div>
              <h2 className="text-lg font-black text-[var(--nm-text)] tracking-wide">
                {hasActiveFilters ? "Total (Filtrat)" : "Total General"}
              </h2>
            </div>
          </div>
          <button
            onClick={() => setShowReportModal(true)}
            className="nm-btn flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-black text-sky-600 dark:text-sky-400 active:scale-95"
            title="Deschide Foaia Oficială de Pontaj (PDF / Excel)"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Raport Pontaj</span>
          </button>
        </div>

        <div className="text-center p-3.5 nm-inset relative z-10 rounded-2xl">
          <p className="text-4xl font-black font-mono tracking-tight text-[var(--nm-text)]">
            {formatHoursMinutes(grandTotals.total)}
          </p>
          <p className="text-[10px] font-bold text-[var(--nm-text-muted)] mt-1 uppercase tracking-wider">Total Ore Lucrate</p>
        </div>
      </div>

      {/* 2. Calendar (Neo-Skeuomorphic Console) */}
      <div className="nm-card p-5 sm:p-6 mx-2 transition-all duration-300 relative overflow-hidden z-10">

        {/* Navigation */}
        <div className="flex items-center justify-between mb-4 relative z-10">
          <button
            onClick={handlePrevMonth}
            className="nm-btn-round !w-10 !h-10 text-[var(--nm-text)]"
            aria-label="Luna anterioară"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="nm-inset-sm px-4 py-1.5">
            <h3 className="font-black text-base sm:text-lg text-[var(--nm-text)] capitalize tracking-wide">
              {getMonthName(currentMonth)}
            </h3>
          </div>

          <button
            onClick={handleNextMonth}
            className="nm-btn-round !w-10 !h-10 text-[var(--nm-text)]"
            aria-label="Luna următoare"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>


        {/* Grid */}
        <div className="relative z-10">
          <div className="grid grid-cols-7 mb-3">
            {weekDays.map((day, index) => (
              <div
                key={`${day}-${index}`}
                className="h-8 flex items-center justify-center text-xs font-bold text-gray-400 dark:text-gray-400 uppercase tracking-wider"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {calendarDays.map((date, index) => {
              if (!date)
                return <div key={`empty-${index}`} className="h-10 sm:h-12" />;

              const isSelected = areDatesEqual(date, selectedDate);
              const isToday = areDatesEqual(date, new Date());
              const dateKey = getDateKey(date);
              const hasData = sessionsByDate.has(dateKey);
              const isHoliday = settings.legalHolidays?.includes(dateKey);
              const specialDay = specialDaysMap.get(dateKey);

              let dayClasses = "text-gray-700 dark:text-white hover:bg-gray-100 dark:hover:bg-white/10"; // Default

              if (hasData) {
                dayClasses = "bg-[#FF3B30] text-white shadow-md shadow-red-500/20 border border-red-500/50 relative overflow-hidden";
              } else if (specialDay?.type === 'CO') {
                dayClasses = "bg-emerald-600 text-white shadow-md shadow-emerald-600/30 border border-emerald-400/80 font-black";
              } else if (specialDay?.type === 'CM') {
                dayClasses = "bg-amber-600 text-white shadow-md shadow-amber-600/30 border border-amber-400/80 font-black";
              } else if (specialDay?.type === 'RECUPERARE') {
                dayClasses = "bg-sky-600 text-white shadow-md shadow-sky-600/30 border border-sky-400/80 font-black";
              } else if (isSelected) {
                dayClasses = "bg-[#2ECC71] text-white shadow-md shadow-emerald-500/20 scale-105 rounded-xl ring-2 ring-emerald-400/40";
              } else if (isToday) {
                dayClasses = "bg-blue-50 dark:bg-sky-950/60 text-blue-600 dark:text-sky-300 border-2 border-blue-500 dark:border-sky-400 font-black shadow-sm";
              } else if (isHoliday) {
                dayClasses = "bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 border-2 border-amber-400/60 shadow-sm";
              }

              return (
                <button
                  key={index}
                  onClick={() => setSelectedDate(date)}
                  className={`
                      relative h-10 sm:h-12 rounded-xl flex flex-col items-center justify-center text-sm font-bold transition-all duration-200
                      ${dayClasses}
                  `}
                  title={specialDay ? `${specialDay.type}: ${dateKey}` : isHoliday ? "Sărbătoare Legală în România 🇷🇴" : undefined}
                >
                  <span className="relative z-10">{date.getDate()}</span>
                  {hasData && (
                    <div className="w-1.5 h-1.5 bg-white rounded-full absolute bottom-1.5 shadow-sm"></div>
                  )}
                  {specialDay && !hasData && (
                    <span className="text-[7px] font-black absolute top-0.5 left-1 tracking-tighter opacity-90 uppercase">
                      {specialDay.type}
                    </span>
                  )}
                  {isHoliday && (
                    <>
                      <span className="text-[9px] absolute top-0.5 right-0.5" title="Sărbătoare Legală">🇷🇴</span>
                      {/* Marcaj Tricolor Românesc */}
                      <div className="absolute bottom-0 inset-x-1.5 h-1 rounded-full flex overflow-hidden shadow-sm" title="Tricolor Românesc 🇷🇴">
                        <span className="w-1/3 bg-[#002B7F]"></span>
                        <span className="w-1/3 bg-[#FCD116]"></span>
                        <span className="w-1/3 bg-[#CE1126]"></span>
                      </div>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. Selected Day Details Card - Only shows when a date is selected */}
      {selectedDate && (
        <div className="nm-card mx-2 mt-4 p-5 relative z-20 space-y-4 animate-slide-up">
          <div className="border-b border-[var(--nm-border)] pb-3 flex justify-between items-center">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-black text-[var(--nm-text)] capitalize">
                  {selectedDate.toLocaleDateString("ro-RO", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}
                </h3>
                {selectedSpecialDay && (
                  <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                    selectedSpecialDay.type === 'CO'
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                      : selectedSpecialDay.type === 'CM'
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700'
                      : 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-700'
                  }`}>
                    {selectedSpecialDay.type === 'CO' ? '🏖️ Concediu Odihnă' : selectedSpecialDay.type === 'CM' ? '🏥 Concediu Medical' : '🔄 Recuperare'}
                  </span>
                )}
              </div>
            </div>
            {selectedDaySummary && (
              <div className="nm-inset-sm px-3 py-1 text-right">
                <p className="text-[9px] text-[var(--nm-text-muted)] font-bold uppercase tracking-wider">Total</p>
                <p className="text-base font-black font-mono text-[var(--nm-text)]">
                  {formatHoursMinutes(selectedDaySummary.totalHours)}
                </p>
              </div>
            )}
          </div>

          <div className="pt-4 space-y-4">
            {actionNotice && (
              <div className={`p-3 rounded-2xl text-xs font-bold flex items-center gap-2 ${
                actionNotice.type === 'warning'
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700'
              }`}>
                <span>{actionNotice.type === 'warning' ? '⚠️' : '✅'}</span>
                <span>{actionNotice.text}</span>
              </div>
            )}

            {/* 1. SECȚIUNE MARCARE ZI SPECIALĂ: CO, CM, REC */}
            {/* 1. SECȚIUNE MARCARE ZI SPECIALĂ: CO, CM, REC */}
            <div className="nm-card-sm p-4 space-y-2.5">
              <span className="text-[11px] font-black text-[var(--nm-text-muted)] uppercase tracking-wider block">
                Marchează Ziua în Pontaj:
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => handleToggleSpecialDay('CO')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 active:scale-95 ${
                    selectedSpecialDay?.type === 'CO'
                      ? 'nm-card-sm text-emerald-600 dark:text-emerald-400 border border-emerald-500/40 shadow-sm'
                      : 'nm-btn text-[var(--nm-text-muted)] hover:text-[var(--nm-text)]'
                  }`}
                >
                  <span>🏖️</span>
                  <span>Concediu Odihnă (CO)</span>
                  {selectedSpecialDay?.type === 'CO' && <Check size={14} />}
                </button>

                <button
                  onClick={() => handleToggleSpecialDay('CM')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 active:scale-95 ${
                    selectedSpecialDay?.type === 'CM'
                      ? 'nm-card-sm text-amber-600 dark:text-amber-400 border border-amber-500/40 shadow-sm'
                      : 'nm-btn text-[var(--nm-text-muted)] hover:text-[var(--nm-text)]'
                  }`}
                >
                  <span>🏥</span>
                  <span>Concediu Medical (CM)</span>
                  {selectedSpecialDay?.type === 'CM' && <Check size={14} />}
                </button>

                <button
                  onClick={() => handleToggleSpecialDay('RECUPERARE')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 active:scale-95 ${
                    selectedSpecialDay?.type === 'RECUPERARE'
                      ? 'nm-card-sm text-sky-600 dark:text-sky-400 border border-sky-500/40 shadow-sm'
                      : 'nm-btn text-[var(--nm-text-muted)] hover:text-[var(--nm-text)]'
                  }`}
                >
                  <span>🔄</span>
                  <span>Recuperare</span>
                  {selectedSpecialDay?.type === 'RECUPERARE' && <Check size={14} />}
                </button>
              </div>
            </div>

            {/* 2. SECȚIUNE SCHIMBURI: SCHIMBUL 1 & SCHIMBUL 2 */}
            <div className="nm-card-sm p-4 space-y-3 border-l-4 border-l-indigo-500">
              <span className="text-[11px] font-black text-indigo-500 uppercase tracking-wider block flex items-center gap-1.5">
                <Zap size={14} className="text-amber-500" />
                <span>Înregistrează Tură pentru această zi:</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* SCHIMBUL 1 */}
                <button
                  type="button"
                  onClick={() => {
                    if (selectedDate) {
                      const s1 = SHIFT_PRESETS[0];
                      handleApplyPreset(s1);
                    }
                  }}
                  className="nm-shift-card !p-4 !rounded-2xl text-left transition-all active:scale-95 group"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xl">🌅</span>
                    <span className="nm-inset-sm px-2 py-0.5 text-[9px] font-black uppercase text-amber-500 flex items-center gap-1">
                      <span className="nm-led nm-led-amber !w-1.5 !h-1.5"></span>
                      1-Click
                    </span>
                  </div>
                  <span className="text-xs font-black text-[var(--nm-text)] group-hover:text-amber-500 block">
                    Schimbul 1 (06:30 – 16:30)
                  </span>
                  <span className="text-[10px] text-[var(--nm-text-muted)] block mt-0.5">
                    8h normă + 1.5h suplimentare
                  </span>
                </button>

                {/* SCHIMBUL 2 */}
                <button
                  type="button"
                  onClick={() => setShowShift2Modal(true)}
                  className="nm-shift-card !p-4 !rounded-2xl text-left transition-all active:scale-95 group"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xl">🌙</span>
                    <span className="nm-inset-sm px-2 py-0.5 text-[9px] font-black uppercase text-indigo-500 flex items-center gap-1">
                      <span className="nm-led nm-led-indigo !w-1.5 !h-1.5"></span>
                      Flexibil
                    </span>
                  </div>
                  <span className="text-xs font-black text-[var(--nm-text)] group-hover:text-indigo-500 block">
                    Schimbul 2 (16:30 ➔ plecare)
                  </span>
                  <span className="text-[10px] text-[var(--nm-text-muted)] block mt-0.5">
                    Alege ora când ai plecat ➜
                  </span>
                </button>
              </div>

              {/* Opțiune Sch. 1 scurt */}
              <div className="text-right pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedDate) {
                      const s1Scurt = SHIFT_PRESETS[1];
                      handleApplyPreset(s1Scurt);
                    }
                  }}
                  className="text-[11px] font-bold text-[var(--nm-text-muted)] hover:text-[var(--nm-text)] hover:underline inline-flex items-center gap-1"
                >
                  <span>☀️ Schimbul 1 fără suplimentare (06:30 – 15:00)</span>
                </button>
              </div>
            </div>

            {/* 3. BUTON ADĂUGARE MANUALĂ CU ORE PERSONALIZATE */}
            <button
              onClick={() => {
                setEditingSessionId(null);
                setErrorMessage("");
                setStartHour("06");
                setStartMinute("30");
                setEndHour("15");
                setEndMinute("00");
                setShowAddModal(true);
              }}
              className="nm-power-btn-start w-full py-3.5 rounded-2xl font-black text-sm flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" />
              <span>Adaugă Sesiune Manual (Ore Personalizate)</span>
            </button>
            {selectedDaySummary ? (
              <div className="space-y-4">
                {/* Stats */}
                {settings.hasNoLimit && (
                  <div className="bg-gray-50 dark:bg-white/5 p-3.5 rounded-2xl border border-gray-100 dark:border-white/5 mb-3">
                    <span className="text-xs text-gray-500 dark:text-gray-400 block mb-0.5 font-bold">
                      Venit Estimat
                    </span>
                    <span className="text-lg font-black text-gray-900 dark:text-white">
                      {selectedDaySummary.dailyPay.toLocaleString("ro-RO", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{" "}
                      {settings.currency}
                    </span>
                  </div>
                )}

                {/* Session List */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 dark:text-gray-400 mb-3 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-blue-500" />
                    Sesiuni Înregistrate
                  </h4>
                  <ul className="space-y-2.5">
                    {selectedDaySummary.sessions.map((session, index) => {
                      const sStart = new Date(session.startTime);
                      const sEnd = new Date(session.endTime);
                      const isOvernight = sEnd.getDate() !== sStart.getDate() ||
                        (sEnd.getTime() - sStart.getTime() > 18 * 3600000);

                      return (
                        <li
                          key={session.id || index}
                          className="flex items-center justify-between p-4 nm-card-sm transition-all group"
                        >
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2">
                              <div className="nm-inset-sm px-2 py-0.5 text-[10px] font-black text-[var(--nm-text-muted)] uppercase tracking-wider">
                                Sesiunea {index + 1}
                              </div>
                              {isOvernight && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                  🌙 Tură de noapte (+1 zi)
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[var(--nm-text)]">
                              <Clock className="w-4 h-4 text-blue-500" />
                              <span className="text-lg font-black font-mono tracking-tight">
                                {formatTime(sStart)} - {formatTime(sEnd)}
                              </span>
                              {isOvernight && (
                                <span className="text-xs font-semibold text-indigo-500 dark:text-indigo-400">
                                  (+1 zi)
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-[var(--nm-text-muted)] font-medium mt-0.5">
                              Durată efectivă: {formatHoursMinutes(calculateDurationWithBreak(sStart, sEnd))}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleOpenEditModal(session)}
                              className="nm-btn-round !w-9 !h-9 text-blue-500"
                              title="Editează sesiunea"
                              aria-label="Editează sesiunea"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => {
                                setPendingDeleteSession({
                                  id: session.id || session.originalIndex,
                                  label: `${formatTime(sStart)} - ${formatTime(sEnd)}`,
                                });
                              }}
                              className="nm-btn-round !w-9 !h-9 text-red-500"
                              title="Șterge sesiunea"
                              aria-label="Șterge sesiunea"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center">
                <div className="w-12 h-12 nm-inset rounded-full flex items-center justify-center mx-auto mb-2 text-gray-400">
                  <CalendarIcon className="w-6 h-6" />
                </div>
                <p className="text-[var(--nm-text)] font-black text-base">Nicio sesiune înregistrată</p>
                <p className="text-xs text-[var(--nm-text-muted)] mt-1">
                  Nu există ore înregistrate pentru această zi.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Manual Entry / Edit Modal */}
      {
        showAddModal && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 modal-safe-inset overflow-y-auto">
            <div
              className="absolute inset-0 bg-black/60 backdrop-blur-md"
              onClick={() => {
                setShowAddModal(false);
                setEditingSessionId(null);
              }}
            />
            <div className="relative nm-card p-6 w-full max-w-sm animate-fade-in-up">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-black text-[var(--nm-text)]">
                  {editingSessionId !== null ? "Editează Sesiune" : "Adaugă Sesiune"}
                </h3>
                <button
                  onClick={() => {
                    setShowAddModal(false);
                    setEditingSessionId(null);
                  }}
                  className="nm-btn-round !w-8 !h-8 text-gray-400"
                  aria-label="Închide fereastra"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="nm-inset p-3 rounded-2xl mb-4 text-center">
                <p className="text-sm text-[var(--nm-text)] font-bold">
                  📅 {selectedDate?.toLocaleDateString("ro-RO", { weekday: 'long', day: 'numeric', month: 'long' })}
                </p>
              </div>

              {/* Preseturi rapide în modal */}
              <div className="mb-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-400 block mb-1.5">
                  Alege Presetare Orară Rapidă:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setStartHour("06");
                      setStartMinute("30");
                      setEndHour("16");
                      setEndMinute("30");
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-[11px] font-bold text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 transition-all active:scale-95"
                  >
                    🌅 Sch. 1 (06:30 - 16:30)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setStartHour("06");
                      setStartMinute("30");
                      setEndHour("15");
                      setEndMinute("00");
                    }}
                    className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-white/10 hover:bg-gray-200 text-[11px] font-bold text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-white/10 transition-all active:scale-95"
                  >
                    ☀️ Sch. 1 scurt (06:30 - 15:00)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setStartHour("16");
                      setStartMinute("30");
                      setEndHour("02");
                      setEndMinute("00");
                    }}
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 text-[11px] font-bold text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 transition-all active:scale-95"
                  >
                    🌙 Sch. 2 (16:30 - 02:00)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setStartHour("16");
                      setStartMinute("30");
                      setEndHour("01");
                      setEndMinute("00");
                    }}
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 text-[11px] font-bold text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 transition-all active:scale-95"
                  >
                    🌙 Sch. 2 (16:30 - 01:00)
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {/* Start Time Selector */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
                    Ora Început
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={startHour}
                      onChange={(e) => setStartHour(e.target.value)}
                      className="w-full p-3 bg-gray-50 dark:bg-white/5 text-gray-900 dark:text-white border border-gray-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono text-lg appearance-none font-bold text-center"
                      aria-label="Ora de început"
                    >
                      {Array.from({ length: 24 }).map((_, i) => {
                        const val = String(i).padStart(2, "0");
                        return <option key={val} value={val} className="bg-white dark:bg-[#132337] text-gray-900 dark:text-white">{val}</option>;
                      })}
                    </select>
                    <span className="text-2xl font-bold text-gray-400 dark:text-white/40 self-center">:</span>
                    <select
                      value={startMinute}
                      onChange={(e) => setStartMinute(e.target.value)}
                      className="w-full p-3 bg-gray-50 dark:bg-white/5 text-gray-900 dark:text-white border border-gray-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono text-lg appearance-none font-bold text-center"
                      aria-label="Minutul de început"
                    >
                      {Array.from({ length: 12 }).map((_, i) => { // 0, 5, 10... 55
                        const val = String(i * 5).padStart(2, "0");
                        return <option key={val} value={val} className="bg-white dark:bg-[#132337] text-gray-900 dark:text-white">{val}</option>;
                      })}
                    </select>
                  </div>
                </div>

                {/* End Time Selector */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
                    Ora Sfârșit
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={endHour}
                      onChange={(e) => setEndHour(e.target.value)}
                      className="w-full p-3 bg-gray-50 dark:bg-white/5 text-gray-900 dark:text-white border border-gray-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono text-lg appearance-none font-bold text-center"
                      aria-label="Ora de sfârșit"
                    >
                      {Array.from({ length: 24 }).map((_, i) => {
                        const val = String(i).padStart(2, "0");
                        return <option key={val} value={val} className="bg-white dark:bg-[#132337] text-gray-900 dark:text-white">{val}</option>;
                      })}
                    </select>
                    <span className="text-2xl font-bold text-gray-400 dark:text-white/40 self-center">:</span>
                    <select
                      value={endMinute}
                      onChange={(e) => setEndMinute(e.target.value)}
                      className="w-full p-3 bg-gray-50 dark:bg-white/5 text-gray-900 dark:text-white border border-gray-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono text-lg appearance-none font-bold text-center"
                      aria-label="Minutul de sfârșit"
                    >
                      {Array.from({ length: 12 }).map((_, i) => {
                        const val = String(i * 5).padStart(2, "0");
                        return <option key={val} value={val} className="bg-white dark:bg-[#132337] text-gray-900 dark:text-white">{val}</option>;
                      })}
                    </select>
                  </div>
                </div>

                {preview && (
                  <div className={`p-4 rounded-xl border ${preview.isOvernight ? 'bg-purple-50 dark:bg-purple-900/20 border-purple-200 dark:border-purple-800/30' : 'bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-white/10'}`}>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-sm text-gray-600 dark:text-gray-300 font-medium">Durată calculată:</span>
                      <span className="text-lg font-bold text-gray-900 dark:text-white">{preview.h}h {preview.m > 0 ? `${preview.m}m` : ''}</span>
                    </div>
                    {preview.isOvernight && (
                      <div className="flex items-center gap-2 text-xs font-semibold text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-900/40 p-2 rounded-lg mt-2">
                        <span>🌙</span>
                        <span>Tura de noapte (+1 zi)</span>
                      </div>
                    )}
                  </div>
                )}

                {errorMessage && (
                  <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-300 text-sm rounded-xl flex items-center gap-2 font-bold">
                    <div className="w-2 h-2 rounded-full bg-red-500" />
                    {errorMessage}
                  </div>
                )}

                <button
                  onClick={handleSaveManualSession}
                  className="w-full py-3.5 nm-power-btn-start rounded-2xl font-black transition-all mt-4 text-base"
                >
                  {editingSessionId !== null ? "Actualizează Sesiunea" : "Salvează Sesiunea"}
                </button>
              </div>
            </div>
          </div>
        )}

      {/* 5. MODAL RAPORT PONTAJ LUNAR (PDF / EXCEL) */}
      <MonthlyReportModal
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
        sessions={workSessions}
        year={currentMonth.getFullYear()}
        month={currentMonth.getMonth()}
        settings={settings}
      />

      {/* Confirmare ștergere sesiune */}
      {pendingDeleteSession && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm modal-safe-inset">
          <div className="nm-card p-6 w-full max-w-sm space-y-4 text-center">
            <h3 className="text-lg font-black text-[var(--nm-text)]">Ștergi sesiunea?</h3>
            <p className="text-sm text-[var(--nm-text-muted)] font-mono font-bold">
              {pendingDeleteSession.label}
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                onClick={() => setPendingDeleteSession(null)}
                className="nm-btn py-3 rounded-xl font-bold text-[var(--nm-text)]"
              >
                Anulează
              </button>
              <button
                onClick={() => {
                  onDeleteSession(pendingDeleteSession.id);
                  setPendingDeleteSession(null);
                  showNotice("Sesiunea a fost ștearsă.", 'success');
                }}
                className="nm-power-btn-stop py-3 rounded-xl font-black text-white"
              >
                Șterge
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. MODAL SPECIAL SCHIMBUL 2 PENTRU ZIUA SELECTATĂ */}
      <Shift2Modal
        isOpen={showShift2Modal}
        onClose={() => setShowShift2Modal(false)}
        targetDate={selectedDate || new Date()}
        legalHolidays={settings.legalHolidays}
        normalHoursLimit={settings.normalHoursLimit}
        onSaveSession={(newSession) => {
          if (hasSessionOverlap(newSession, workSessions)) {
            showNotice("Există deja o sesiune care se suprapune cu Schimbul 2!", 'warning');
            return;
          }
          onAddSession(newSession);
          showNotice("Schimbul 2 a fost adăugat în pontaj.", 'success');
        }}
        isToday={areDatesEqual(selectedDate, new Date())}
      />
    </div>
  );
};