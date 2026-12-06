import React, {
  ComponentRef,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from 'react';
import {
  BackHandler,
  Dimensions,
  ScrollView,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from './AuthContext';
import { usePushNotifications } from './PushNotificationsContext';
import {
  createEmptyTutorialState,
  loadTutorialState,
  markTourCompleted,
  resetTutorialState,
  ResolvedTutorialStep,
  resolveTourSteps,
  shouldAutoStartTour,
  SpotlightHole,
  TutorialPersistedState,
  TutorialStorageAdapter,
  TutorialTourContextFlags,
  TutorialTourId,
} from '../lib/tutorial-tours';

const secureStoreTutorialAdapter: TutorialStorageAdapter = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  removeItem: (key) => SecureStore.deleteItemAsync(key),
};

export type MeasurableViewRef = ComponentRef<typeof View>;
export type ScrollableViewRef = ComponentRef<typeof ScrollView>;

export interface RegisteredTarget {
  ref: React.RefObject<MeasurableViewRef | null>;
  scrollRef?: React.RefObject<ScrollableViewRef | null>;
  scrollYRef?: React.MutableRefObject<number>;
}

export interface TourLifecycleHooks {
  onStepChange?: (step: ResolvedTutorialStep) => void;
  onEnd?: () => void;
}

export interface StartTourOptions {
  force?: boolean;
  flags?: TutorialTourContextFlags;
}

export interface AutoStartParams {
  isScreenFocused: boolean;
  isReady: boolean;
  hasOpenModal: boolean;
  flags?: TutorialTourContextFlags;
}

export interface TutorialContextType {
  activeTourId: TutorialTourId | null;
  steps: ResolvedTutorialStep[];
  stepIndex: number;
  currentStep: ResolvedTutorialStep | null;
  measuredHole: SpotlightHole | null;
  isMeasuring: boolean;
  isOverlayVisible: boolean;
  startTour: (tourId: TutorialTourId, options?: StartTourOptions) => void;
  requestAutoStart: (tourId: TutorialTourId, params: AutoStartParams) => void;
  nextStep: () => void;
  prevStep: () => void;
  skipTour: () => void;
  dismissActiveTour: () => void;
  resetAllTours: () => Promise<void>;
  registerTarget: (id: string, entry: RegisteredTarget) => void;
  unregisterTarget: (id: string) => void;
  registerTourHooks: (tourId: TutorialTourId, hooks: TourLifecycleHooks) => () => void;
}

const TutorialContext = createContext<TutorialContextType | undefined>(undefined);

export const TutorialProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user, activeMode, reviewCampaignId } = useAuth();
  const { notificationTarget } = usePushNotifications();
  const insets = useSafeAreaInsets();

  const userId = user?.id ?? null;
  const isReviewAccount = Boolean(reviewCampaignId);
  const hasPendingNotification = Boolean(notificationTarget);

  const [persistedState, setPersistedState] = useState<TutorialPersistedState>(createEmptyTutorialState);
  const [stateLoaded, setStateLoaded] = useState<boolean>(false);

  const [activeTourId, setActiveTourId] = useState<TutorialTourId | null>(null);
  const [steps, setSteps] = useState<ResolvedTutorialStep[]>([]);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [measuredHole, setMeasuredHole] = useState<SpotlightHole | null>(null);
  const [isMeasuring, setIsMeasuring] = useState<boolean>(false);
  const [measureNonce, setMeasureNonce] = useState<number>(0);

  const targetsRef = useRef<Map<string, RegisteredTarget>>(new Map());
  const hooksRef = useRef<Map<TutorialTourId, TourLifecycleHooks>>(new Map());
  const measureSeqRef = useRef<number>(0);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const activeTourIdRef = useRef<TutorialTourId | null>(null);
  activeTourIdRef.current = activeTourId;

  const clearScheduledTimers = useCallback(() => {
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledTimers();
    };
  }, [clearScheduledTimers]);

  const endActiveTour = useCallback(
    (markComplete: boolean) => {
      const closingTourId = activeTourIdRef.current;
      clearScheduledTimers();
      measureSeqRef.current += 1;
      setActiveTourId(null);
      setSteps([]);
      setStepIndex(0);
      setMeasuredHole(null);
      setIsMeasuring(false);

      if (closingTourId) {
        try {
          hooksRef.current.get(closingTourId)?.onEnd?.();
        } catch {
          // Non-blocking cleanup
        }
        if (markComplete && userId) {
          setPersistedState((prev) => ({
            ...prev,
            completed: {
              ...prev.completed,
              [closingTourId]: new Date().toISOString(),
            },
          }));
          void markTourCompleted(secureStoreTutorialAdapter, userId, closingTourId).catch(() => {
            // Keep optimistic in-memory completion if SecureStore write fails
          });
        }
      }
    },
    [clearScheduledTimers, userId]
  );

  // Load persisted tutorial state per userId
  useEffect(() => {
    let active = true;
    endActiveTour(false);
    setPersistedState(createEmptyTutorialState());
    setStateLoaded(false);

    if (!userId) {
      return () => {
        active = false;
      };
    }

    void loadTutorialState(secureStoreTutorialAdapter, userId).then((loaded) => {
      if (!active) return;
      setPersistedState(loaded);
      setStateLoaded(true);
    });

    return () => {
      active = false;
    };
  }, [userId, endActiveTour]);

  // Dismiss active tour when switching GM <-> Player mode or when a push target arrives
  useEffect(() => {
    if (activeTourIdRef.current) {
      endActiveTour(false);
    }
  }, [activeMode, endActiveTour]);

  useEffect(() => {
    if (notificationTarget && activeTourIdRef.current) {
      endActiveTour(false);
    }
  }, [notificationTarget, endActiveTour]);

  const currentStep = useMemo<ResolvedTutorialStep | null>(() => {
    if (!activeTourId || steps.length === 0) return null;
    return steps[stepIndex] ?? null;
  }, [activeTourId, steps, stepIndex]);

  const isOverlayVisible = Boolean(activeTourId && currentStep);

  const registerTarget = useCallback((id: string, entry: RegisteredTarget) => {
    targetsRef.current.set(id, entry);
  }, []);

  const unregisterTarget = useCallback((id: string) => {
    targetsRef.current.delete(id);
  }, []);

  const registerTourHooks = useCallback((tourId: TutorialTourId, hooks: TourLifecycleHooks) => {
    hooksRef.current.set(tourId, hooks);
    return () => {
      if (hooksRef.current.get(tourId) === hooks) {
        hooksRef.current.delete(tourId);
      }
    };
  }, []);

  const startTour = useCallback(
    (tourId: TutorialTourId, options?: StartTourOptions) => {
      if (!options?.force && persistedState.completed[tourId]) {
        return;
      }
      if (activeTourIdRef.current && activeTourIdRef.current !== tourId) {
        endActiveTour(false);
      }
      const registeredIds = new Set<string>(targetsRef.current.keys());
      const resolved = resolveTourSteps(tourId, registeredIds, options?.flags ?? {});
      if (resolved.length === 0) return;

      clearScheduledTimers();
      setActiveTourId(tourId);
      setSteps(resolved);
      setStepIndex(0);
      setMeasuredHole(null);
      setMeasureNonce((n) => n + 1);
    },
    [persistedState.completed, endActiveTour, clearScheduledTimers]
  );

  const requestAutoStart = useCallback(
    (tourId: TutorialTourId, params: AutoStartParams) => {
      const canStart = shouldAutoStartTour({
        tourId,
        state: persistedState,
        stateLoaded,
        hasActiveTour: Boolean(activeTourIdRef.current),
        isScreenFocused: params.isScreenFocused,
        isReviewAccount,
        hasPendingNotification,
        hasOpenModal: params.hasOpenModal,
        isReady: params.isReady,
      });
      if (!canStart) return;
      startTour(tourId, { force: false, flags: params.flags });
    },
    [persistedState, stateLoaded, isReviewAccount, hasPendingNotification, startTour]
  );

  const nextStep = useCallback(() => {
    if (!activeTourIdRef.current) return;
    if (stepIndex < steps.length - 1) {
      setStepIndex((idx) => idx + 1);
    } else {
      endActiveTour(true);
    }
  }, [stepIndex, steps.length, endActiveTour]);

  const prevStep = useCallback(() => {
    if (!activeTourIdRef.current) return;
    setStepIndex((idx) => Math.max(0, idx - 1));
  }, []);

  const skipTour = useCallback(() => {
    endActiveTour(true);
  }, [endActiveTour]);

  const dismissActiveTour = useCallback(() => {
    endActiveTour(false);
  }, [endActiveTour]);

  const resetAllTours = useCallback(async () => {
    endActiveTour(false);
    setPersistedState(createEmptyTutorialState());
    if (userId) {
      await resetTutorialState(secureStoreTutorialAdapter, userId).catch(() => undefined);
    }
  }, [endActiveTour, userId]);

  // Measure active step target (with auto-scroll inside ScrollView when out of viewport)
  useEffect(() => {
    if (!activeTourId || !currentStep) {
      setMeasuredHole(null);
      setIsMeasuring(false);
      return;
    }

    const seq = ++measureSeqRef.current;
    clearScheduledTimers();

    try {
      hooksRef.current.get(activeTourId)?.onStepChange?.(currentStep);
    } catch {
      // Non-blocking hook call
    }

    if (!currentStep.targetId) {
      setMeasuredHole(null);
      setIsMeasuring(false);
      return;
    }

    setIsMeasuring(true);
    const targetId = currentStep.targetId;
    const pad = currentStep.padding;
    const radius = currentStep.borderRadius;

    const finalizeMeasure = (attemptScroll: boolean) => {
      if (measureSeqRef.current !== seq) return;
      const entry = targetsRef.current.get(targetId);
      const node = entry?.ref.current;
      if (!node || typeof node.measureInWindow !== 'function') {
        setMeasuredHole(null);
        setIsMeasuring(false);
        return;
      }

      node.measureInWindow((x: number, y: number, width: number, height: number) => {
        if (measureSeqRef.current !== seq) return;
        if (width <= 0 || height <= 0) {
          setMeasuredHole(null);
          setIsMeasuring(false);
          return;
        }

        const win = Dimensions.get('window');
        const topBound = insets.top + 54;
        const bottomBound = win.height - insets.bottom - 92;
        const needsScroll =
          attemptScroll &&
          Boolean(entry?.scrollRef?.current) &&
          (y < topBound || y + height > bottomBound);

        if (needsScroll && entry?.scrollRef?.current) {
          const currentScrollY = entry.scrollYRef?.current ?? 0;
          const desiredTop = Math.max(topBound + 16, Math.round(win.height * 0.25));
          const delta = y - desiredTop;
          const nextScrollY = Math.max(0, currentScrollY + delta);
          entry.scrollRef.current.scrollTo({ y: nextScrollY, animated: true });
          scheduleTimer(() => finalizeMeasure(false), 360);
          return;
        }

        setMeasuredHole({
          x: x - pad,
          y: y - pad,
          width: width + pad * 2,
          height: height + pad * 2,
          radius,
        });
        setIsMeasuring(false);
      });
    };

    scheduleTimer(() => finalizeMeasure(true), 90);

    return () => {
      clearScheduledTimers();
    };
  }, [activeTourId, currentStep, stepIndex, measureNonce, insets.top, insets.bottom, clearScheduledTimers, scheduleTimer]);

  // Re-measure on screen dimension changes while tour is open
  useEffect(() => {
    if (!isOverlayVisible) return;
    const sub = Dimensions.addEventListener('change', () => {
      setMeasureNonce((n) => n + 1);
    });
    return () => {
      sub.remove();
    };
  }, [isOverlayVisible]);

  // Android hardware back closes the tutorial overlay safely
  useEffect(() => {
    if (!isOverlayVisible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      skipTour();
      return true;
    });
    return () => sub.remove();
  }, [isOverlayVisible, skipTour]);

  const value = useMemo<TutorialContextType>(
    () => ({
      activeTourId,
      steps,
      stepIndex,
      currentStep,
      measuredHole,
      isMeasuring,
      isOverlayVisible,
      startTour,
      requestAutoStart,
      nextStep,
      prevStep,
      skipTour,
      dismissActiveTour,
      resetAllTours,
      registerTarget,
      unregisterTarget,
      registerTourHooks,
    }),
    [
      activeTourId,
      steps,
      stepIndex,
      currentStep,
      measuredHole,
      isMeasuring,
      isOverlayVisible,
      startTour,
      requestAutoStart,
      nextStep,
      prevStep,
      skipTour,
      dismissActiveTour,
      resetAllTours,
      registerTarget,
      unregisterTarget,
      registerTourHooks,
    ]
  );

  return <TutorialContext.Provider value={value}>{children}</TutorialContext.Provider>;
};

export function useTutorial(): TutorialContextType {
  const ctx = useContext(TutorialContext);
  if (!ctx) {
    throw new Error('useTutorial must be used inside a TutorialProvider');
  }
  return ctx;
}
