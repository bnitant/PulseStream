import { useCallback, useRef } from 'react';
import type { PointerEvent, RefObject } from 'react';

/** Adds a restrained pointer-parallax response to opted-in depth layers. */
export function useSpatialField<T extends HTMLElement>(): {
  ref: RefObject<T>;
  onPointerMove: (event: PointerEvent<T>) => void;
  onPointerLeave: () => void;
} {
  const ref = useRef<T>(null);
  const frameRef = useRef<number | null>(null);
  const latestRef = useRef<{ x: number; y: number } | null>(null);

  const apply = useCallback(() => {
    frameRef.current = null;
    const root = ref.current;
    const point = latestRef.current;
    if (!root || !point) return;
    root.style.setProperty('--field-x', `${point.x * 12}px`);
    root.style.setProperty('--field-y', `${point.y * 9}px`);
    root.querySelectorAll<HTMLElement>('[data-spatial-depth]').forEach((layer) => {
      const depth = Math.max(1, Number(layer.dataset.spatialDepth) || 12);
      const intensity = depth / 30;
      layer.style.setProperty('--spatial-z', `${depth}px`);
      layer.style.setProperty('--spatial-shift-x', `${point.x * intensity * 9}px`);
      layer.style.setProperty('--spatial-shift-y', `${point.y * intensity * 7}px`);
      layer.style.setProperty('--spatial-tilt-x', `${-point.y * intensity * 1.2}deg`);
      layer.style.setProperty('--spatial-tilt-y', `${point.x * intensity * 1.5}deg`);
    });
  }, []);

  const onPointerMove = useCallback((event: PointerEvent<T>) => {
    if (event.pointerType === 'touch') return;
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    latestRef.current = {
      x: Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2)),
      y: Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2)),
    };
    if (frameRef.current === null) frameRef.current = window.requestAnimationFrame(apply);
  }, [apply]);

  const onPointerLeave = useCallback(() => {
    latestRef.current = { x: 0, y: 0 };
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    frameRef.current = window.requestAnimationFrame(apply);
  }, [apply]);

  return { ref, onPointerMove, onPointerLeave };
}
