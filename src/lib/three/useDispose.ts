import { useEffect, useRef } from 'react';

const pendingDisposals = new WeakMap<object, ReturnType<typeof setTimeout>>();

/**
 * React 19 StrictMode-safe GPU resource disposal for useMemo-allocated
 * Three.js geometries, materials, textures, and material bundles.
 * Defers disposal by one macrotask and cancels it if StrictMode
 * immediately re-mounts the same memoized object reference.
 */
export function useSafeDispose<T extends object>(resource: T, dispose: (r: T) => void): void {
  const disposeRef = useRef(dispose);
  useEffect(() => {
    disposeRef.current = dispose;
  });

  useEffect(() => {
    const pending = pendingDisposals.get(resource);
    if (pending !== undefined) {
      clearTimeout(pending);
      pendingDisposals.delete(resource);
    }
    return () => {
      const timer = setTimeout(() => {
        pendingDisposals.delete(resource);
        disposeRef.current(resource);
      }, 0);
      pendingDisposals.set(resource, timer);
    };
  }, [resource]);
}
