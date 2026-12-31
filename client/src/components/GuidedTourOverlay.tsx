import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Lightbulb,
  X,
} from 'lucide-react';
import { ROLE_META } from '../config/permissions';
import { useAuth } from '../context/AuthContext';
import { useTutorial } from '../context/TutorialContext';

export const GuidedTourOverlay: React.FC = () => {
  const { currentUser } = useAuth();
  const { isOpen, currentStep, stepIndex, steps, nextStep, prevStep, skipTour } = useTutorial();

  if (!isOpen || !currentStep || !currentUser) return null;

  const progressPct = Math.round(((stepIndex + 1) / steps.length) * 100);
  const isLast = stepIndex === steps.length - 1;
  const roleMeta = ROLE_META[currentUser.role];

  return (
    <div className="fixed bottom-5 right-5 z-50 w-[min(420px,calc(100vw-2rem))] rounded-2xl border border-nexora-blue/30 bg-white shadow-elevated overflow-hidden no-print">
      {/* Header */}
      <div className="bg-gradient-to-r from-nexora-navy via-nexora-navyLight to-nexora-violet px-5 py-3.5 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
            <Compass className="h-4 w-4 text-blue-200" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-200">
                Guided Tour • Step {stepIndex + 1} of {steps.length}
              </span>
            </div>
            <h4 className="truncate text-sm font-bold">{currentStep.title}</h4>
          </div>
        </div>
        <button
          type="button"
          onClick={skipTour}
          aria-label="Close tutorial"
          className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full bg-slate-100">
        <div
          className="h-full bg-gradient-to-r from-nexora-blue to-nexora-violet transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Body */}
      <div className="p-5 space-y-3.5 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${roleMeta.badgeClasses}`}>
            {currentUser.role} Guide
          </span>
          <span className="font-mono text-[11px] text-slate-400">{currentStep.route}</span>
        </div>

        <p className="text-xs leading-relaxed text-slate-700">{currentStep.summary}</p>

        <ul className="space-y-1.5">
          {currentStep.actionChecklist.map((item) => (
            <li key={item} className="flex items-start gap-2 text-xs text-slate-800">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900">
          <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-600 mt-0.5" />
          <span>{currentStep.tip}</span>
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={skipTour}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            Skip Tour
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={prevStep}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <button
              type="button"
              onClick={nextStep}
              className="inline-flex items-center gap-1 rounded-lg bg-nexora-blue px-3.5 py-1.5 text-xs font-bold text-white hover:bg-nexora-blueHover"
            >
              {isLast ? 'Finish Tour' : 'Next'}
              {!isLast && <ArrowRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
