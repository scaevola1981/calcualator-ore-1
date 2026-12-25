import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback } from "react";
import {
  Clock,
  Home,
  History,
  Settings as SettingsIcon,
  Calculator,
  Zap,
  Square,
  RotateCw,
  Play,
  Sun,
  Moon,
  CheckCircle2,
  AlertTriangle
} from "lucide-react";
import { ChartCard } from "./components/ChartCard";
import { HistoryPage } from "./components/HistoryPage";
import { SettingsPage } from "./components/SettingsPage";
import { CalculatorPage } from "./components/CalculatorPage";
import { Shift2Modal } from "./components/Shift2Modal";
import { OnboardingModal, type OnboardingResult } from "./components/OnboardingModal";
import type { WorkSession, AppSettings } from "./types";
import {
  splitHoursByDay,
  calculateDurationWithBreak,
  calculateMonthlyStats,
  hasSessionOverlap,
  roundEntryTime,
  roundExitTime
} from "./utils/timeRounding";
import { getLocalISODate } from './utils/dateUtils';
import { LEGAL_HOLIDAYS, mergeLegalHolidays } from './utils/holidays';
import { initializeNotifications, scheduleShiftAlerts, cancelShiftAlerts } from './services/notifications';
import { SHIFT_PRESETS, createSessionFromPreset } from './utils/shiftPresets';
import { applyWorkProfile, createCustomShiftSession, resolveWorkRules } from './utils/workProfiles';
import { Preferences } from '@capacitor/preferences';

const STORAGE_KEYS = {
  SETTINGS: 'appSettings_v2',
  IS_WORKING: 'isWorking_v2',
  START_TIME: 'startTime_v2',
  WORK_SESSIONS: 'workSessions_v2'
};

type AppPage = "home" | "history" | "settings" | "calculator";

interface NavItemProps {
  id: AppPage;
  activePage: AppPage;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  onSelect: (id: AppPage) => void;
}

const NavItem: React.FC<NavItemProps> = ({ id, activePage, label, icon: Icon, onSelect }) => {
  const isActive = activePage === id;
  return (
    <button
      onClick={() => onSelect(id)}
      className={`flex flex-col items-center justify-center flex-1 py-2 px-1 rounded-2xl transition-colors duration-150 ${
        isActive
          ? "nm-nav-active font-semibold"
          : "text-[var(--nm-text-muted)] hover:text-[var(--nm-text)]"
      }`}
    >
      <Icon size={20} strokeWidth={isActive ? 2.25 : 1.75} />
      <span className="text-[11px] leading-none mt-1">{label}</span>
    </button>
  );
};

const App: React.FC = () => {
  const [page, setPage] = useState<AppPage>("home");
  const [isLoading, setIsLoading] = useState(true);

  // --- STATE MANAGEMENT ---
  const [isWorking, setIsWorking] = useState<boolean>(false);
  const [startTime, setStartTime] = useState<Date | null>(null);
  const [workSessions, setWorkSessions] = useState<WorkSession[]>([]);

  const [settings, setSettings] = useState<AppSettings>({
    normalHoursLimit: 8,
    hasNoLimit: false,
    hourlyRate: 0,
    currency: "RON",
    salaryMode: "monthly",
    monthlySalary: 0,
    grossSalary: 0,
    workingDaysPerMonth: 21,
    salaryIsGross: true,
    taxRatePercent: 0,
    overtimeMultiplier: 1,
    theme: 'light',
    legalHolidays: LEGAL_HOLIDAYS,
    userName: '',
    employeeId: '',
    companyName: '',
    department: '',
    jobTitle: '',
    standardAdvance: 0,
    mealTicketValue: 40,
    sporRegieFixed: 0,
  });

  const [currentTime, setCurrentTime] = useState(new Date());
  const [weekOffset, setWeekOffset] = useState(0);
  const [showStopConfirmation, setShowStopConfirmation] = useState(false);
  const [isShift2ModalOpen, setIsShift2ModalOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'warning' } | null>(null);

  const workRules = useMemo(() => resolveWorkRules(settings), [settings]);

  // --- STARTUP LOGIC (P2 & P3) ---
  useEffect(() => {
    const loadData = async () => {
      try {
        // 1. Load Settings & merge dynamic Romanian legal holidays (2025–2030)
        let loadedSettings: AppSettings = settings;
        const { value: settingsVal } = await Preferences.get({ key: STORAGE_KEYS.SETTINGS });
        const { value: sessionsVal } = await Preferences.get({ key: STORAGE_KEYS.WORK_SESSIONS });

        if (settingsVal) {
          const parsed = JSON.parse(settingsVal);
          loadedSettings = {
            ...settings,
            ...parsed,
            legalHolidays: mergeLegalHolidays(parsed.legalHolidays, 2025, 2030),
          };
          setSettings(loadedSettings);

          // Apply Theme Immediately to prevent flash
          if (parsed.theme === 'dark') {
            document.documentElement.classList.add('dark');
          } else {
            document.documentElement.classList.remove('dark');
          }
        } else if (!sessionsVal) {
          // Utilizator nou-nouț (fără setări sau sesiuni salvate) -> deschide Onboarding
          setShowOnboarding(true);
        }

        // 2. Load State
        const { value: isWorkingVal } = await Preferences.get({ key: STORAGE_KEYS.IS_WORKING });
        const { value: startTimeVal } = await Preferences.get({ key: STORAGE_KEYS.START_TIME });
        let loadedStart: Date | null = null;
        if (startTimeVal && JSON.parse(startTimeVal) !== null) {
          loadedStart = new Date(JSON.parse(startTimeVal));
          setStartTime(loadedStart);
        }
        if (isWorkingVal) {
          const working = JSON.parse(isWorkingVal);
          setIsWorking(working);
          if (working && loadedStart && (loadedSettings.smartAlertsEnabled ?? true)) {
            scheduleShiftAlerts(loadedSettings.userName || 'utilizator', loadedStart);
          }
        }

        // 3. Load Sessions (Preserve complete history for reporting & backups)
        if (sessionsVal) {
          const sessions = JSON.parse(sessionsVal).map((s: any) => ({
            id: s.id || `${new Date(s.startTime).getTime()}-${Math.random().toString(36).substring(2, 9)}`,
            startTime: new Date(s.startTime),
            endTime: new Date(s.endTime),
            modeFlag: s.modeFlag ?? false,
          }));
          setWorkSessions(sessions);
        }

        // 4. Initialize Notifications ONCE (P3)
        initializeNotifications();

      } catch (e) {
        console.error("Error loading data:", e);
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, []);

  // --- PERSISTENCE EFFECTS (Sync on Change) ---
  useEffect(() => {
    if (isLoading) return; // Don't save defaults before loading
    Preferences.set({ key: STORAGE_KEYS.SETTINGS, value: JSON.stringify(settings) });
  }, [settings, isLoading]);

  useEffect(() => {
    if (isLoading) return; // Don't save defaults before loading
    Preferences.set({ key: STORAGE_KEYS.IS_WORKING, value: JSON.stringify(isWorking) });
    Preferences.set({ key: STORAGE_KEYS.START_TIME, value: JSON.stringify(startTime) });
  }, [isWorking, startTime, isLoading]);

  useEffect(() => {
    if (isLoading) return; // Don't save defaults before loading
    Preferences.set({ key: STORAGE_KEYS.WORK_SESSIONS, value: JSON.stringify(workSessions) });
  }, [workSessions, isLoading]);


  // --- TIMER (Runs only while a shift is active) ---
  useEffect(() => {
    if (!isWorking) return;
    setCurrentTime(new Date());
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, [isWorking]);

  // --- THEME TOGGLE (Runtime updates) ---
  useLayoutEffect(() => {
    if (isLoading) return; // Handled in loadData
    const isDark = settings.theme === 'dark';
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0B0F17' : '#F6F7F9');
    }
  }, [settings.theme, isLoading]);

  // --- HANDLERS ---
  const handleStartStop = () => {
    if (isWorking) setShowStopConfirmation(true);
    else {
      // Manual Start
      const now = new Date();
      const roundedStart = roundEntryTime(now); // Apply rounding
      setIsWorking(true);
      setStartTime(roundedStart);
      if (settings.smartAlertsEnabled ?? true) {
        scheduleShiftAlerts(settings.userName || 'Dorobanțu Nicolae-Florin', roundedStart);
      }
    }
  };

  const confirmStop = () => {
    if (startTime) {
      const now = new Date();
      const roundedEnd = roundExitTime(now); // Apply rounding

      const newSession: WorkSession = {
        id: `${new Date(startTime).getTime()}-${Math.random().toString(36).substring(2, 9)}`,
        startTime: startTime,
        endTime: roundedEnd,
        modeFlag: settings.hasNoLimit,
      };

      cancelShiftAlerts();
      setWorkSessions((prev) => [...prev, newSession]);
      setStartTime(null);
      setIsWorking(false);
      setShowStopConfirmation(false);
    }
  };

  // --- IN-APP TOAST NOTIFICATION ---
  const addNotification = useCallback((message: string, type: 'success' | 'warning' = 'success') => {
    setToastMessage({ text: message, type });
    setTimeout(() => setToastMessage(null), 4000);
  }, []);

  const handleManualAddSession = (session: { startTime: Date; endTime: Date }): boolean => {
    const rStart = roundEntryTime(session.startTime);
    const rEnd = roundExitTime(session.endTime);
    if (hasSessionOverlap({ startTime: rStart, endTime: rEnd }, workSessions)) {
      addNotification("Există deja o sesiune care se suprapune cu acest interval!", 'warning');
      return false;
    }
    const newSession: WorkSession = {
      id: `${new Date(rStart).getTime()}-${Math.random().toString(36).substring(2, 9)}`,
      startTime: rStart,
      endTime: rEnd,
      modeFlag: settings.hasNoLimit,
    };
    setWorkSessions(prev => [...prev, newSession]);
    return true;
  };

  const handleStartShift2Live = () => {
    const now = new Date();
    const start1630 = new Date(now);
    if (now.getHours() < 8) {
      // După miezul nopții -> tura a început ieri la 16:30
      start1630.setDate(start1630.getDate() - 1);
      start1630.setHours(16, 30, 0, 0);
    } else if (now.getHours() < 16 || (now.getHours() === 16 && now.getMinutes() < 30)) {
      // Înainte de 16:30 azi -> pornim de acum ca startTime să nu fie în viitor
      start1630.setTime(now.getTime());
    } else {
      start1630.setHours(16, 30, 0, 0);
    }
    setIsWorking(true);
    setStartTime(start1630);
    if (settings.smartAlertsEnabled ?? true) {
      scheduleShiftAlerts(settings.userName || 'Dorobanțu Nicolae-Florin', start1630);
    }
    const startLabel = start1630.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
    addNotification(`Cronometru Schimbul 2 pornit live (start setat la ${startLabel})!`);
  };

  const handleUpdateSession = (identifier: string | number, newStart: Date, newEnd: Date) => {
    const rStart = roundEntryTime(newStart);
    const rEnd = roundExitTime(newEnd);
    setWorkSessions(prev => prev.map((s, idx) => {
      const isMatch = (s.id && s.id === identifier) ||
                      idx === identifier ||
                      String(idx) === String(identifier) ||
                      (s.id && String(s.id) === String(identifier));
      if (isMatch) {
        return {
          ...s,
          startTime: rStart,
          endTime: rEnd,
        };
      }
      return s;
    }));
  };

  const handleDeleteSession = (identifier: string | number) => {
    setWorkSessions(prev => {
      if (typeof identifier === 'string') {
        return prev.filter(s => s.id !== identifier);
      }
      const newSessions = [...prev];
      newSessions.splice(identifier, 1);
      return newSessions;
    });
  };

  // --- CALCULATIONS ---
  // 1. Current Week Data for Chart
  const weeklyChartData = useMemo(() => {
    const days = [];
    const labels = ["L", "M", "M", "J", "V", "S", "D"];
    const now = new Date();
    // Calculate start of generic week (Monday) based on offset
    const currentDay = now.getDay(); // 0=Sun
    const distToMon = currentDay === 0 ? -6 : 1 - currentDay;
    const monday = new Date(now);
    monday.setDate(now.getDate() + distToMon + (weekOffset * 7));
    monday.setHours(12, 0, 0, 0);

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      let dailyTotalHours = 0;

      // Sum stored sessions
      workSessions.forEach(s => {
        const sDate = new Date(s.startTime);
        if (sDate.toDateString() === d.toDateString()) {
          dailyTotalHours += calculateDurationWithBreak(new Date(s.startTime), new Date(s.endTime));
        }
      });

      // Add active session if shift started on this day
      if (isWorking && startTime) {
        const sDate = new Date(startTime);
        if (sDate.toDateString() === d.toDateString()) {
          dailyTotalHours += calculateDurationWithBreak(new Date(startTime), new Date(currentTime));
        }
      }

      const { normalHours, overtimeHours } = splitHoursByDay(
        dailyTotalHours, d, settings.normalHoursLimit, settings.hasNoLimit, settings.legalHolidays
      );

      days.push({
        name: `${labels[i]} ${d.getDate()}`,
        dayLetter: labels[i],
        dayDate: d.getDate(),
        fullDate: getLocalISODate(d),
        "Ore Normale": parseFloat(normalHours.toFixed(2)),
        "Ore Suplimentare": parseFloat(overtimeHours.toFixed(2))
      });
    }
    return days;
  }, [workSessions, isWorking, startTime, currentTime, weekOffset, settings]);

  const currentWeekInfo = useMemo(() => {
    const now = new Date();
    const currentDay = now.getDay();
    const distToMon = currentDay === 0 ? -6 : 1 - currentDay;
    const monday = new Date(now);
    monday.setDate(now.getDate() + distToMon + (weekOffset * 7));
    monday.setHours(12, 0, 0, 0);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const monthNames = ["Ian", "Feb", "Mar", "Apr", "Mai", "Iun", "Iul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const startDay = monday.getDate();
    const endDay = sunday.getDate();
    const startMonth = monthNames[monday.getMonth()];
    const endMonth = monthNames[sunday.getMonth()];

    const rangeStr = startMonth === endMonth
      ? `${startDay} - ${endDay} ${startMonth}`
      : `${startDay} ${startMonth} - ${endDay} ${endMonth}`;

    let title = "SĂPTĂMÂNA CURENTĂ";
    if (weekOffset === -1) title = "SĂPTĂMÂNA PRECEDENTĂ";
    else if (weekOffset < -1) title = `ACUM ${Math.abs(weekOffset)} SĂPTĂMÂNI`;
    else if (weekOffset === 1) title = "SĂPTĂMÂNA VIITOARE";
    else if (weekOffset > 1) title = `PESTE ${weekOffset} SĂPTĂMÂNI`;

    let totalNormal = 0;
    let totalOvertime = 0;
    weeklyChartData.forEach(d => {
      totalNormal += d["Ore Normale"] || 0;
      totalOvertime += d["Ore Suplimentare"] || 0;
    });

    return {
      title,
      subtitle: rangeStr,
      totalNormal,
      totalOvertime,
      totalHours: totalNormal + totalOvertime,
      isCurrentWeek: weekOffset === 0,
    };
  }, [weekOffset, weeklyChartData]);

  // 2. Grand Totals (Monthly) for Cards — sursă unică de adevăr
  const currentMonthStats = useMemo(() => {
    const now = new Date();
    const combinedSessions: WorkSession[] =
      isWorking && startTime
        ? [...workSessions, { id: '__active__', startTime, endTime: currentTime }]
        : workSessions;
    const stats = calculateMonthlyStats(combinedSessions, now.getFullYear(), now.getMonth(), settings);
    return {
      totalNormal: stats.normalHours,
      totalOvertime: stats.overtimeHours,
      daysWorked: stats.daysWorked,
      ticketDaysCount: stats.ticketDaysCount,
    };
  }, [workSessions, isWorking, startTime, currentTime, settings]);

  // Helper
  const formatTime = (hours: number) => {
    const h = Math.floor(hours);
    const m = Math.floor((hours - h) * 60);
    return `${h}h ${m}m`;
  };

  const formatHoursMinutes = (hoursDecimal: number) => {
    if (isNaN(hoursDecimal) || hoursDecimal < 0) return "0h 00m";
    const totalMinutes = Math.round(hoursDecimal * 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  };

  const formatElapsedTimer = (start: Date, now: Date) => {
    const totalSec = Math.max(0, Math.floor((now.getTime() - start.getTime()) / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Prevent render until loaded (Prevents Flash of Unstyled Content / wrong theme)
  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--nm-bg)] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const handleHardRefresh = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.unregister()));
      }
    } catch (e) {
      console.warn('Hard refresh error:', e);
    }
    const cleanUrl = window.location.origin + window.location.pathname;
    window.location.href = cleanUrl + '?ts=' + Date.now();
  };

  return (
    <div id="app-root" className="min-h-screen bg-[var(--nm-bg)]">
      {/* Top Safe Area Status Bar Shield */}
      <div className="top-safe-area-shield" aria-hidden="true" />

      <div className="max-w-[480px] mx-auto min-h-screen relative">

        <div className="relative z-10 flex flex-col min-h-screen">

          {/* FLOATING TOAST NOTIFICATION */}
          {toastMessage && (
            <div className="fixed top-12 left-4 right-4 z-[80] flex justify-center pointer-events-none animate-fade-in">
              <div className={`max-w-[420px] w-full px-3.5 py-2.5 rounded-xl shadow-lg border text-xs font-medium flex items-center gap-2 ${
                toastMessage.type === 'warning'
                  ? 'bg-amber-50 dark:bg-amber-950 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100'
                  : 'bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
              }`}>
                {toastMessage.type === 'warning' ? (
                  <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                <span>{toastMessage.text}</span>
              </div>
            </div>
          )}

          {/* MAIN CONTENT AREA */}
          <main className="flex-1 relative">
            {page === "home" && (
              <div className="animate-fade-in px-4 pb-[104px] space-y-4">
                {/* Clean Minimal Header */}
                <header className="pt-4 header-safe-top pb-1 flex justify-between items-center gap-3">
                  <div className="min-w-0">
                    <h1 className="text-xl sm:text-2xl font-bold text-[var(--nm-text)] tracking-tight truncate">
                      {settings.userName ? `Salut, ${settings.userName.split(' ')[0]}` : 'Salut'}
                    </h1>
                    <p className="text-xs font-medium text-[var(--nm-text-muted)] capitalize mt-0.5">
                      {new Date().toLocaleDateString("ro-RO", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <button
                    onClick={handleHardRefresh}
                    title="Reîmprospătează aplicația (Curăță Cache)"
                    aria-label="Reîmprospătează aplicația"
                    className="nm-btn-round shrink-0"
                  >
                    <RotateCw size={16} />
                  </button>
                </header>

                {/* Active Live Shift Banner */}
                {isWorking && startTime && (
                  <div className="nm-card p-4 border-l-4 border-l-emerald-500 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="nm-led nm-led-green animate-pulse" />
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                          Tură activă
                        </span>
                      </div>
                      <p className="text-2xl font-bold tabular-nums text-[var(--nm-text)] mt-0.5">
                        {formatElapsedTimer(startTime, currentTime)}
                      </p>
                      <p className="text-xs text-[var(--nm-text-muted)] tabular-nums">
                        De la {startTime.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <button
                      onClick={() => setShowStopConfirmation(true)}
                      className="nm-power-btn-stop px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0"
                    >
                      <Square size={12} fill="currentColor" />
                      <span>Oprește</span>
                    </button>
                  </div>
                )}

                {/* ROW 1: Monthly Stats (Normal & Overtime) */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="nm-card p-4 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[var(--nm-text-muted)]">
                      <span className="text-xs font-medium">Ore normale</span>
                      <Clock size={15} className="text-blue-600 dark:text-blue-400" />
                    </div>
                    <h3 className="text-2xl font-bold tabular-nums tracking-tight text-[var(--nm-text)] mt-2.5">
                      {formatTime(currentMonthStats.totalNormal)}
                    </h3>
                    <p className="text-[11px] text-[var(--nm-text-muted)] mt-0.5">
                      Luna curentă
                    </p>
                  </div>

                  <div className="nm-card p-4 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[var(--nm-text-muted)]">
                      <span className="text-xs font-medium">Ore suplim.</span>
                      <Zap size={15} className="text-indigo-600 dark:text-indigo-400" />
                    </div>
                    <h3 className="text-2xl font-bold tabular-nums tracking-tight text-indigo-600 dark:text-indigo-400 mt-2.5">
                      {formatTime(currentMonthStats.totalOvertime)}
                    </h3>
                    <p className="text-[11px] text-[var(--nm-text-muted)] mt-0.5">
                      Luna curentă
                    </p>
                  </div>
                </div>

                {/* ROW 2: Meal Tickets */}
                <div className="nm-card p-4 flex justify-between items-center">
                  <div>
                    <p className="text-xs font-medium text-[var(--nm-text-muted)]">
                      Tichete masă (L–V)
                    </p>
                    <h3 className="text-xl font-bold tabular-nums text-[var(--nm-text)] mt-1 flex items-baseline gap-1">
                      {currentMonthStats.ticketDaysCount}
                      <span className="text-xs font-medium text-[var(--nm-text-muted)]">buc</span>
                    </h3>
                  </div>

                  <div className="text-right">
                    <p className="text-xs font-medium text-[var(--nm-text-muted)]">
                      Valoare totală
                    </p>
                    <h3 className="text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1 flex items-baseline justify-end gap-1">
                      {currentMonthStats.ticketDaysCount * (settings.mealTicketValue ?? 22)}
                      <span className="text-xs font-medium text-[var(--nm-text-muted)]">RON</span>
                    </h3>
                  </div>
                </div>

                {/* Quick Shift Entry (Adaptive by Work Profile) */}
                <div className="nm-card p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[var(--nm-text)]">
                      Înregistrează tura de azi
                    </h2>
                    <span className="text-[11px] font-medium text-[var(--nm-text-muted)]">
                      {workRules.overtimeCalcMode === 'monthly'
                        ? 'Normă lunară (12/24)'
                        : workRules.workProfile === 'standard_8h'
                        ? 'Standard L–V'
                        : 'Acces rapid'}
                    </span>
                  </div>

                  {workRules.overtimeCalcMode === 'monthly' ? (
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const start = workRules.shift12DayStart || '07:00';
                          const end = workRules.shift12DayEnd || '19:00';
                          const newSession = createCustomShiftSession(new Date(), start, end);
                          if (handleManualAddSession(newSession)) {
                            addNotification(`Tură de zi (${start} – ${end}) înregistrată.`);
                          }
                        }}
                        className="nm-shift-card p-3.5 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-center justify-between">
                          <Sun size={18} className="text-amber-500" />
                          <span className="text-[10px] font-medium text-[var(--nm-text-muted)]">12h</span>
                        </div>
                        <div>
                          <h4 className="text-sm font-semibold text-[var(--nm-text)]">Tură Zi</h4>
                          <p className="text-xs tabular-nums text-[var(--nm-text-muted)] mt-0.5">
                            {workRules.shift12DayStart || '07:00'} – {workRules.shift12DayEnd || '19:00'}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const start = workRules.shift12NightStart || '19:00';
                          const end = workRules.shift12NightEnd || '07:00';
                          const newSession = createCustomShiftSession(new Date(), start, end);
                          if (handleManualAddSession(newSession)) {
                            addNotification(`Tură de noapte (${start} – ${end}) înregistrată.`);
                          }
                        }}
                        className="nm-shift-card p-3.5 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-center justify-between">
                          <Moon size={18} className="text-indigo-500" />
                          <span className="text-[10px] font-medium text-[var(--nm-text-muted)]">12h • +1 zi</span>
                        </div>
                        <div>
                          <h4 className="text-sm font-semibold text-[var(--nm-text)]">Tură Noapte</h4>
                          <p className="text-xs tabular-nums text-[var(--nm-text-muted)] mt-0.5">
                            {workRules.shift12NightStart || '19:00'} – {workRules.shift12NightEnd || '07:00'}
                          </p>
                        </div>
                      </button>
                    </div>
                  ) : workRules.workProfile === 'standard_8h' ? (
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const newSession = createCustomShiftSession(new Date(), '08:00', '16:00');
                          if (handleManualAddSession(newSession)) {
                            addNotification("Program (08:00 – 16:00) înregistrat.");
                          }
                        }}
                        className="nm-shift-card p-3.5 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-center justify-between">
                          <Sun size={18} className="text-amber-500" />
                          <span className="text-[10px] font-medium text-[var(--nm-text-muted)]">8h</span>
                        </div>
                        <div>
                          <h4 className="text-sm font-semibold text-[var(--nm-text)]">Program 08:00</h4>
                          <p className="text-xs tabular-nums text-[var(--nm-text-muted)] mt-0.5">08:00 – 16:00</p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const newSession = createCustomShiftSession(new Date(), '09:00', '17:00');
                          if (handleManualAddSession(newSession)) {
                            addNotification("Program (09:00 – 17:00) înregistrat.");
                          }
                        }}
                        className="nm-shift-card p-3.5 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-center justify-between">
                          <Clock size={18} className="text-blue-500" />
                          <span className="text-[10px] font-medium text-[var(--nm-text-muted)]">8h</span>
                        </div>
                        <div>
                          <h4 className="text-sm font-semibold text-[var(--nm-text)]">Program 09:00</h4>
                          <p className="text-xs tabular-nums text-[var(--nm-text-muted)] mt-0.5">09:00 – 17:00</p>
                        </div>
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            const s1 = SHIFT_PRESETS[0];
                            const newSession = createSessionFromPreset(s1, new Date());
                            if (handleManualAddSession(newSession)) {
                              addNotification("Schimbul 1 (06:30 – 16:30) înregistrat.");
                            }
                          }}
                          className="nm-shift-card p-3.5 flex flex-col justify-between gap-2"
                        >
                          <div className="flex items-center justify-between">
                            <Sun size={18} className="text-amber-500" />
                            <span className="text-[10px] font-medium text-[var(--nm-text-muted)]">8h + 1.5h</span>
                          </div>
                          <div>
                            <h4 className="text-sm font-semibold text-[var(--nm-text)]">
                              Schimbul 1
                            </h4>
                            <p className="text-xs tabular-nums text-[var(--nm-text-muted)] mt-0.5">
                              06:30 – 16:30
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setIsShift2ModalOpen(true)}
                          className="nm-shift-card p-3.5 flex flex-col justify-between gap-2"
                        >
                          <div className="flex items-center justify-between">
                            <Moon size={18} className="text-indigo-500" />
                            <span className="text-[10px] font-medium text-[var(--nm-text-muted)]">Flexibil</span>
                          </div>
                          <div>
                            <h4 className="text-sm font-semibold text-[var(--nm-text)]">
                              Schimbul 2
                            </h4>
                            <p className="text-xs tabular-nums text-[var(--nm-text-muted)] mt-0.5">
                              16:30 – plecare
                            </p>
                          </div>
                        </button>
                      </div>

                      <div className="pt-2 border-t border-[var(--nm-border)] flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleStartShift2Live}
                          className="nm-btn py-1.5 px-3 rounded-lg text-xs font-medium text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5"
                        >
                          <Play size={12} fill="currentColor" />
                          <span>Pornește Sch. 2 live</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const s1Scurt = SHIFT_PRESETS[1];
                            const newSession = createSessionFromPreset(s1Scurt, new Date());
                            if (handleManualAddSession(newSession)) {
                              addNotification("Schimbul 1 scurt (06:30 – 15:00) înregistrat.");
                            }
                          }}
                          className="nm-btn py-1.5 px-3 rounded-lg text-xs font-medium text-[var(--nm-text-muted)] hover:text-[var(--nm-text)] flex items-center gap-1.5"
                        >
                          <Sun size={12} />
                          <span>Sch. 1 (8h)</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* ROW 3: Chart Card */}
                <ChartCard
                  title={currentWeekInfo.title}
                  subtitle={currentWeekInfo.subtitle}
                  data={weeklyChartData}
                  hasNoLimit={settings.hasNoLimit}
                  onPrevWeek={() => setWeekOffset(w => w - 1)}
                  onNextWeek={() => setWeekOffset(w => Math.min(0, w + 1))}
                  isNextDisabled={weekOffset >= 0}
                  isDark={settings.theme === 'dark'}
                  weekTotals={{
                    normal: currentWeekInfo.totalNormal,
                    overtime: currentWeekInfo.totalOvertime,
                    total: currentWeekInfo.totalHours,
                  }}
                />
              </div>
            )}

            {page === "history" && (
              <HistoryPage
                workSessions={workSessions}
                settings={settings}
                formatHoursMinutes={formatHoursMinutes}
                todaySessions={workSessions.filter(s => new Date(s.startTime).toDateString() === new Date().toDateString())}
                onAddSession={handleManualAddSession} // Use wrapper to apply rounding
                onUpdateSession={handleUpdateSession}
                onDeleteSession={handleDeleteSession}
                addNotification={addNotification}
                onSettingsChange={setSettings}
              />
            )}

            {page === "calculator" && (
              <CalculatorPage settings={settings} onSettingsChange={setSettings} workSessions={workSessions} />
            )}

            {page === "settings" && (
              <SettingsPage
                settings={settings}
                onSettingsChange={setSettings}
                workSessions={workSessions}
                onSessionsChange={setWorkSessions}
              />
            )}
          </main>

          {/* BOTTOM NAVIGATION (Compact Frosted Dock) */}
          <nav className="fixed left-0 right-0 z-50 flex justify-center w-full px-3 pointer-events-none bottom-dock-fixed" aria-label="Navigare principală">
            <div className="max-w-[460px] w-full pointer-events-auto nm-nav-dock">
              <div className="flex items-center justify-between h-16 px-2 gap-1">
                <NavItem id="home" activePage={page} label="Acasă" icon={Home} onSelect={setPage} />
                <NavItem id="history" activePage={page} label="Istoric" icon={History} onSelect={setPage} />

                <button
                  id="navbar-start-stop-btn"
                  onClick={handleStartStop}
                  title={isWorking ? "Oprește tura de muncă" : "Pornește tura de muncă"}
                  aria-label={isWorking ? "Oprește tura de muncă" : "Pornește tura de muncă"}
                  className={`flex items-center justify-center w-12 h-12 rounded-2xl shrink-0 mx-1 shadow-sm ${
                    isWorking ? 'nm-power-btn-stop' : 'nm-power-btn-start'
                  }`}
                >
                  {isWorking ? (
                    <Square fill="currentColor" size={16} />
                  ) : (
                    <Play fill="currentColor" size={18} className="ml-0.5" />
                  )}
                </button>

                <NavItem id="calculator" activePage={page} label="Calcul" icon={Calculator} onSelect={setPage} />
                <NavItem id="settings" activePage={page} label="Setări" icon={SettingsIcon} onSelect={setPage} />
              </div>
            </div>
          </nav>

          {/* CONFIRMATION MODAL */}
          {showStopConfirmation && (
            <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 modal-safe-inset bg-black/50 backdrop-blur-sm animate-fade-in overflow-y-auto">
              <div className="nm-card p-6 w-full max-w-sm shadow-xl space-y-5">
                <div className="text-center">
                  <h3 className="text-lg font-bold text-[var(--nm-text)]">Oprești sesiunea?</h3>
                  <p className="text-sm text-[var(--nm-text-muted)] mt-1 tabular-nums">
                    Durată lucrată: {formatTime((new Date().getTime() - (startTime?.getTime() || 0)) / 3600000)}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button onClick={() => setShowStopConfirmation(false)} className="nm-btn py-2.5 px-4 rounded-xl text-sm font-medium">
                    Anulează
                  </button>
                  <button onClick={confirmStop} className="nm-power-btn-stop py-2.5 px-4 rounded-xl text-sm font-semibold">
                    Oprește
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* MODAL SPECIAL PENTRU SCHIMBUL 2 */}
          <Shift2Modal
            isOpen={isShift2ModalOpen}
            onClose={() => setIsShift2ModalOpen(false)}
            targetDate={new Date()}
            legalHolidays={settings.legalHolidays}
            normalHoursLimit={settings.normalHoursLimit}
            onSaveSession={(newSession) => {
              if (handleManualAddSession(newSession)) {
                addNotification("Schimbul 2 salvat cu succes în pontaj!");
              }
            }}
            isToday={true}
            onStartLiveTimerFrom1630={handleStartShift2Live}
          />

          {/* ONBOARDING PENTRU UTILIZATORI NOI */}
          {showOnboarding && (
            <OnboardingModal
              onComplete={(data: OnboardingResult) => {
                setSettings((prev) => ({
                  ...applyWorkProfile(prev, data.workProfile),
                  userName: data.userName,
                  grossSalary: data.grossSalary,
                  mealTicketValue: data.mealTicketValue,
                  standardAdvance: data.standardAdvance,
                  onboardingCompleted: true,
                }));
                setShowOnboarding(false);
                addNotification("Profilul a fost configurat!");
              }}
              onSkip={() => {
                setSettings((prev) => ({ ...prev, onboardingCompleted: true }));
                setShowOnboarding(false);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}; // End Component

export default App;
