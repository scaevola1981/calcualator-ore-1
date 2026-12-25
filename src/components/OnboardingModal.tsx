import React, { useState } from 'react';
import { Briefcase, Clock, Moon, Check } from 'lucide-react';
import type { WorkProfileId } from '../types';
import { WORK_PROFILE_LIST } from '../utils/workProfiles';

export interface OnboardingResult {
  userName: string;
  workProfile: Exclude<WorkProfileId, 'custom'>;
  grossSalary: number;
  mealTicketValue: number;
  standardAdvance: number;
}

interface OnboardingModalProps {
  onComplete: (data: OnboardingResult) => void;
  onSkip: () => void;
}

const getProfileIcon = (id: Exclude<WorkProfileId, 'custom'>) => {
  if (id === 'shift_12_24') return Moon;
  if (id === 'standard_8h') return Briefcase;
  return Clock;
};

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ onComplete, onSkip }) => {
  const [userName, setUserName] = useState('');
  const [workProfile, setWorkProfile] = useState<Exclude<WorkProfileId, 'custom'>>('shift_12_24');
  const [grossSalary, setGrossSalary] = useState<string>('');
  const [mealTicketValue, setMealTicketValue] = useState<string>('40');
  const [standardAdvance, setStandardAdvance] = useState<string>('0');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onComplete({
      userName: userName.trim(),
      workProfile,
      grossSalary: Math.max(0, parseFloat(grossSalary) || 0),
      mealTicketValue: Math.max(0, parseFloat(mealTicketValue) || 0),
      standardAdvance: Math.max(0, parseFloat(standardAdvance) || 0),
    });
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm modal-safe-inset overflow-y-auto">
      <div className="nm-card w-full max-w-md overflow-hidden my-auto">
        <div className="p-5 border-b border-[var(--nm-border)]">
          <h2 className="text-lg font-bold text-[var(--nm-text)]">Configurare rapidă</h2>
          <p className="text-xs text-[var(--nm-text-muted)] mt-0.5">
            Alege cum lucrezi ca să calculăm corect orele și salariul.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Nume */}
          <div>
            <label className="block text-xs font-medium text-[var(--nm-text-muted)] mb-1">
              Nume (opțional)
            </label>
            <input
              type="text"
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder="ex: Ion Popescu"
              className="w-full nm-inset px-3.5 py-2.5 text-sm text-[var(--nm-text)]"
            />
          </div>

          {/* Profil de lucru */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--nm-text-muted)]">
              Regim de lucru
            </span>
            <div className="space-y-2">
              {WORK_PROFILE_LIST.map((preset) => {
                const Icon = getProfileIcon(preset.id);
                const selected = workProfile === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setWorkProfile(preset.id)}
                    className={`w-full p-3 rounded-xl border text-left flex items-start gap-3 transition-colors ${
                      selected
                        ? 'bg-[var(--nm-accent-soft)] border-[var(--nm-accent)] text-[var(--nm-text)]'
                        : 'nm-btn border-[var(--nm-border)]'
                    }`}
                  >
                    <Icon
                      size={18}
                      className={`mt-0.5 shrink-0 ${
                        selected ? 'text-[var(--nm-accent)]' : 'text-[var(--nm-text-muted)]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--nm-text)]">
                          {preset.name}
                        </span>
                        {selected && <Check size={15} className="text-[var(--nm-accent)] shrink-0" />}
                      </div>
                      <p className="text-[11px] text-[var(--nm-text-muted)] mt-0.5 leading-snug">
                        {preset.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Salariu brut */}
          <div>
            <label className="block text-xs font-medium text-[var(--nm-text-muted)] mb-1">
              Salariu brut lunar (RON)
            </label>
            <input
              type="number"
              inputMode="decimal"
              value={grossSalary}
              onChange={(e) => setGrossSalary(e.target.value)}
              placeholder="ex: 5500"
              className="w-full nm-inset px-3.5 py-2.5 text-sm font-semibold tabular-nums text-[var(--nm-text)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--nm-text-muted)] mb-1">
                Bon masă (RON/zi)
              </label>
              <input
                type="number"
                inputMode="decimal"
                value={mealTicketValue}
                onChange={(e) => setMealTicketValue(e.target.value)}
                placeholder="40"
                className="w-full nm-inset px-3.5 py-2.5 text-sm font-semibold tabular-nums text-[var(--nm-text)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--nm-text-muted)] mb-1">
                Avans lunar (RON)
              </label>
              <input
                type="number"
                inputMode="decimal"
                value={standardAdvance}
                onChange={(e) => setStandardAdvance(e.target.value)}
                placeholder="0"
                className="w-full nm-inset px-3.5 py-2.5 text-sm font-semibold tabular-nums text-[var(--nm-text)]"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-2">
            <button
              type="submit"
              className="w-full nm-power-btn-start py-3 rounded-xl text-sm font-semibold"
            >
              Salvează și începe
            </button>
            <button
              type="button"
              onClick={onSkip}
              className="w-full py-2 text-xs font-medium text-[var(--nm-text-muted)] hover:text-[var(--nm-text)]"
            >
              Configurez mai târziu în Setări
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
