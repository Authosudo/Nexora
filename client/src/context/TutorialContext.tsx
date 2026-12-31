import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROLE_TUTORIALS, type TutorialStep } from '../config/tutorials';
import { useAuth } from './AuthContext';

interface TutorialContextValue {
  isOpen: boolean;
  stepIndex: number;
  steps: TutorialStep[];
  currentStep: TutorialStep | null;
  activeTargetId: string | null;
  startTour: () => void;
  nextStep: () => void;
  prevStep: () => void;
  skipTour: () => void;
}

const TutorialContext = createContext<TutorialContextValue | null>(null);

function tourStorageKey(userId: string): string {
  return `nexora_tour_completed_${userId}`;
}

export const TutorialProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  const steps = useMemo<TutorialStep[]>(
    () => (currentUser ? ROLE_TUTORIALS[currentUser.role] : []),
    [currentUser]
  );

  // Auto-launch role-specific tutorial on a brand-new user's very first sign-in
  useEffect(() => {
    if (!isAuthenticated || !currentUser) {
      setIsOpen(false);
      setStepIndex(0);
      return;
    }
    const alreadyDone = localStorage.getItem(tourStorageKey(currentUser.id));
    if (!alreadyDone && steps.length > 0) {
      setStepIndex(0);
      setIsOpen(true);
      navigate(steps[0].route);
    }
  }, [isAuthenticated, currentUser?.id, steps.length]);

  const markCompleted = useCallback(() => {
    if (currentUser) {
      localStorage.setItem(tourStorageKey(currentUser.id), 'true');
    }
    setIsOpen(false);
    setStepIndex(0);
  }, [currentUser]);

  const startTour = useCallback(() => {
    if (steps.length === 0) return;
    setStepIndex(0);
    setIsOpen(true);
    navigate(steps[0].route);
  }, [navigate, steps]);

  const nextStep = useCallback(() => {
    if (stepIndex >= steps.length - 1) {
      markCompleted();
      return;
    }
    const next = stepIndex + 1;
    setStepIndex(next);
    navigate(steps[next].route);
  }, [stepIndex, steps, navigate, markCompleted]);

  const prevStep = useCallback(() => {
    if (stepIndex <= 0) return;
    const prev = stepIndex - 1;
    setStepIndex(prev);
    navigate(steps[prev].route);
  }, [stepIndex, steps, navigate]);

  const currentStep = isOpen ? steps[stepIndex] ?? null : null;

  const value = useMemo<TutorialContextValue>(
    () => ({
      isOpen,
      stepIndex,
      steps,
      currentStep,
      activeTargetId: currentStep?.targetTourId ?? null,
      startTour,
      nextStep,
      prevStep,
      skipTour: markCompleted,
    }),
    [isOpen, stepIndex, steps, currentStep, startTour, nextStep, prevStep, markCompleted]
  );

  return <TutorialContext.Provider value={value}>{children}</TutorialContext.Provider>;
};

export function useTutorial(): TutorialContextValue {
  const ctx = useContext(TutorialContext);
  if (!ctx) {
    throw new Error('useTutorial must be used inside <TutorialProvider>.');
  }
  return ctx;
}
