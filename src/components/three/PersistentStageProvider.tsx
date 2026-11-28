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

interface PersistentStageActionsValue {
  mountSlot: (slotId: string, container: HTMLDivElement, props: ModelStageProps) => void;
  updateSlotProps: (slotId: string, props: ModelStageProps) => void;
  unmountSlot: (slotId: string) => void;
  getStageEverReady: () => boolean;
}

const PersistentStageActionsContext = createContext<PersistentStageActionsValue | null>(null);
const PersistentStageReadyContext = createContext<boolean>(false);

const INITIAL_STAGE_PROPS: ModelStageProps = {
  model: DISTILLATION_MODEL_ENTRY,
  preview: true,
  paused: true,
};

function areStagePropsEqual(a: ModelStageProps, b: ModelStageProps): boolean {
  if (
    a.model !== b.model ||
    a.cutaway !== b.cutaway ||
    a.shellMode !== b.shellMode ||
    a.colorMode !== b.colorMode ||
    a.distillState !== b.distillState ||
    a.trayExtractEnabled !== b.trayExtractEnabled ||
    a.lowPower !== b.lowPower ||
    a.preview !== b.preview ||
    a.paused !== b.paused ||
    a.hideDefaultLoader !== b.hideDefaultLoader ||
    a.cameraPresets !== b.cameraPresets ||
    a.activePresetId !== b.activePresetId ||
    a.focusNonce !== b.focusNonce ||
    a.selectedPartId !== b.selectedPartId ||
    a.highlightedPartId !== b.highlightedPartId ||
    a.spin !== b.spin ||
    a.drawerOffsetPx !== b.drawerOffsetPx
  ) {
    return false;
  }

  if (a.overlays === b.overlays) return true;
  if (!a.overlays || !b.overlays) return false;
  return (
    a.overlays.flowPath === b.overlays.flowPath &&
    a.overlays.heatPath === b.overlays.heatPath &&
    a.overlays.isolate === b.overlays.isolate &&
    a.overlays.explode === b.overlays.explode
  );
}

export function usePersistentStageReady(): boolean {
  return useContext(PersistentStageReadyContext);
}

export function PersistentStageProvider({ children }: { children: ReactNode }) {
  const parkingRef = useRef<HTMLDivElement | null>(null);
  const hostElRef = useRef<HTMLDivElement | null>(null);
  const activeSlotIdRef = useRef<string | null>(null);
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

  const getStageEverReady = useCallback(() => stageEverReadyRef.current, []);

  const handleStageReady = useCallback(() => {
    stageEverReadyRef.current = true;
    setStageEverReady(true);
    onReadyCallbackRef.current?.();
  }, []);

  const handlePartSelect = useCallback((partId: string | null) => {
    onPartSelectCallbackRef.current?.(partId);
  }, []);

  const actionsValue = useMemo<PersistentStageActionsValue>(
    () => ({
      mountSlot,
      updateSlotProps,
      unmountSlot,
      getStageEverReady,
    }),
    [mountSlot, updateSlotProps, unmountSlot, getStageEverReady],
  );

  return (
    <PersistentStageActionsContext.Provider value={actionsValue}>
      <PersistentStageReadyContext.Provider value={stageEverReady}>
        {children}
      </PersistentStageReadyContext.Provider>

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
    </PersistentStageActionsContext.Provider>
  );
}

/**
 * Viewport slot that reparents the persistent WebGL canvas host directly into
 * the current route (Hero cover or full-screen Lab) without recreating WebGL.
 */
export function PersistentStageViewport(props: ModelStageProps) {
  const actions = useContext(PersistentStageActionsContext);
  const slotId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  const lastSentPropsRef = useRef<ModelStageProps | null>(null);
  const onReadyRef = useRef(props.onReady);
  const onPartSelectRef = useRef(props.onPartSelect);

  useEffect(() => {
    onReadyRef.current = props.onReady;
    onPartSelectRef.current = props.onPartSelect;
  }, [props.onReady, props.onPartSelect]);

  const stableOnReady = useCallback(() => {
    onReadyRef.current?.();
  }, []);

  const stableOnPartSelect = useCallback((partId: string | null) => {
    onPartSelectRef.current?.(partId);
  }, []);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!actions || !el) return;
    const initialWrapped: ModelStageProps = {
      ...propsRef.current,
      onReady: stableOnReady,
      onPartSelect: stableOnPartSelect,
    };
    lastSentPropsRef.current = initialWrapped;
    actions.mountSlot(slotId, el, initialWrapped);
    return () => {
      lastSentPropsRef.current = null;
      actions.unmountSlot(slotId);
    };
  }, [actions, slotId, stableOnReady, stableOnPartSelect]);

  useEffect(() => {
    propsRef.current = props;
    if (!actions) return;
    const wrapped: ModelStageProps = {
      ...props,
      onReady: stableOnReady,
      onPartSelect: stableOnPartSelect,
    };
    const prev = lastSentPropsRef.current;
    if (prev && areStagePropsEqual(prev, wrapped)) {
      return;
    }
    lastSentPropsRef.current = wrapped;
    actions.updateSlotProps(slotId, wrapped);
  });

  return <div ref={containerRef} className="relative h-full w-full" />;
}
