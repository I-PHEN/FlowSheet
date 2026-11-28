'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import type { ModelStageProps } from '@/components/three/ModelStage';
import { DISTILLATION_MODEL_ENTRY } from '@/lib/three/types';

const ModelStage = dynamic(() => import('@/components/three/ModelStage'), {
  ssr: false,
  loading: () => null,
});

interface PersistentStageContextValue {
  stageEverReady: boolean;
  mountSlot: (slotId: string, container: HTMLDivElement, props: ModelStageProps) => void;
  updateSlotProps: (slotId: string, props: ModelStageProps) => void;
  unmountSlot: (slotId: string) => void;
}

const PersistentStageContext = createContext<PersistentStageContextValue | null>(null);

const INITIAL_STAGE_PROPS: ModelStageProps = {
  model: DISTILLATION_MODEL_ENTRY,
  preview: true,
  paused: true,
};

export function usePersistentStageReady(): boolean {
  const ctx = useContext(PersistentStageContext);
  return ctx?.stageEverReady ?? false;
}

export function PersistentStageProvider({ children }: { children: ReactNode }) {
  const parkingRef = useRef<HTMLDivElement | null>(null);
  const hostElRef = useRef<HTMLDivElement | null>(null);
  const activeSlotIdRef = useRef<string | null>(null);
  const slotPropsRef = useRef<ModelStageProps>(INITIAL_STAGE_PROPS);
  const onReadyCallbackRef = useRef<(() => void) | undefined>(undefined);
  const onPartSelectCallbackRef = useRef<((partId: string | null) => void) | undefined>(undefined);

  const [portalTarget, setPortalTarget] = useState<HTMLDivElement | null>(null);
  const [isParked, setIsParked] = useState(true);
  const [stageEverReady, setStageEverReady] = useState(false);
  const stageEverReadyRef = useRef(false);
  const [activeProps, setActiveProps] = useState<ModelStageProps>(INITIAL_STAGE_PROPS);

  const ensureHost = useCallback(() => {
    if (typeof document === 'undefined') return null;
    if (!hostElRef.current) {
      const el = document.createElement('div');
      el.style.width = '100%';
      el.style.height = '100%';
      el.style.position = 'relative';
      hostElRef.current = el;
    }
    return hostElRef.current;
  }, []);

  const mountSlot = useCallback(
    (slotId: string, container: HTMLDivElement, props: ModelStageProps) => {
      const el = ensureHost();
      if (!el) return;

      activeSlotIdRef.current = slotId;
      onReadyCallbackRef.current = props.onReady;
      onPartSelectCallbackRef.current = props.onPartSelect;
      slotPropsRef.current = props;

      if (el.parentElement !== container) {
        container.appendChild(el);
      }

      window.requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'));
      });

      queueMicrotask(() => {
        if (activeSlotIdRef.current !== slotId) return;
        setPortalTarget(el);
        setIsParked(false);
        setActiveProps(props);
        if (stageEverReadyRef.current) {
          onReadyCallbackRef.current?.();
        }
      });
    },
    [ensureHost],
  );

  const updateSlotProps = useCallback((slotId: string, props: ModelStageProps) => {
    if (activeSlotIdRef.current !== slotId) return;
    onReadyCallbackRef.current = props.onReady;
    onPartSelectCallbackRef.current = props.onPartSelect;
    slotPropsRef.current = props;
    queueMicrotask(() => {
      if (activeSlotIdRef.current !== slotId) return;
      setActiveProps(props);
    });
  }, []);

  const unmountSlot = useCallback((slotId: string) => {
    if (activeSlotIdRef.current !== slotId) return;
    activeSlotIdRef.current = null;
    const el = hostElRef.current;
    const park = parkingRef.current;
    if (el && park && el.parentElement !== park) {
      park.appendChild(el);
    }
    queueMicrotask(() => {
      if (activeSlotIdRef.current !== null) return;
      setIsParked(true);
    });
  }, []);

  const handleStageReady = useCallback(() => {
    stageEverReadyRef.current = true;
    setStageEverReady(true);
    onReadyCallbackRef.current?.();
  }, []);

  const handlePartSelect = useCallback((partId: string | null) => {
    onPartSelectCallbackRef.current?.(partId);
  }, []);

  const value = useMemo<PersistentStageContextValue>(
    () => ({
      stageEverReady,
      mountSlot,
      updateSlotProps,
      unmountSlot,
    }),
    [stageEverReady, mountSlot, updateSlotProps, unmountSlot],
  );

  return (
    <PersistentStageContext.Provider value={value}>
      {children}

      {/* Hidden off-DOM parking bay when user navigates to non-3D spec routes */}
      <div
        ref={parkingRef}
        className="pointer-events-none fixed -left-[9999px] top-0 h-px w-px overflow-hidden opacity-0"
        aria-hidden="true"
      />

      {portalTarget &&
        createPortal(
          <ModelStage
            {...activeProps}
            paused={isParked || Boolean(activeProps.paused)}
            onReady={handleStageReady}
            onPartSelect={handlePartSelect}
          />,
          portalTarget,
        )}
    </PersistentStageContext.Provider>
  );
}

/**
 * Viewport slot that reparents the persistent WebGL canvas host directly into
 * the current route (Hero cover or full-screen Lab) without recreating WebGL.
 */
export function PersistentStageViewport(props: ModelStageProps) {
  const ctx = useContext(PersistentStageContext);
  const slotId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);

  useLayoutEffect(() => {
    propsRef.current = props;
    const el = containerRef.current;
    if (!ctx || !el) return;
    ctx.mountSlot(slotId, el, propsRef.current);
    return () => {
      ctx.unmountSlot(slotId);
    };
  }, [ctx, slotId]);

  useEffect(() => {
    propsRef.current = props;
    ctx?.updateSlotProps(slotId, props);
  }, [ctx, slotId, props]);

  return <div ref={containerRef} className="relative h-full w-full" />;
}
