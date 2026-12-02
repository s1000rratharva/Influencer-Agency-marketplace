"use client";

import { useEffect, useRef } from "react";
import { cn } from "cn";

/**
 * Tracks the pointer and writes its position to `--spot-x` / `--spot-y`,
 * which the global `.fx-spotlight` rule turns into a soft grayscale halo
 * that follows the cursor. Purely decorative — never captures events.
 *
 * getBoundingClientRect is cached and only invalidated on resize/scroll to
 * avoid a forced layout read on every pointermove. The CSS variable writes
 * are batched through requestAnimationFrame so they never block the main
 * thread more than once per frame.
 */
export function Spotlight({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const rafId = useRef<number | null>(null);
  const rectRef = useRef<DOMRect | null>(null);

  // Cache the rect once and invalidate it on resize or scroll.
  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;

    const updateRect = () => {
      rectRef.current = null; // mark stale; will be re-read on next move
    };

    window.addEventListener("resize", updateRect, { passive: true });
    window.addEventListener("scroll", updateRect, { passive: true });

    return () => {
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect);
      if (rafId.current !== null) cancelAnimationFrame(rafId.current);
    };
  }, []);

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const node = nodeRef.current;
    if (!node) return;

    // Capture event coords synchronously (the event object is pooled).
    const clientX = event.clientX;
    const clientY = event.clientY;

    if (rafId.current !== null) return; // already a frame queued — skip

    rafId.current = requestAnimationFrame(() => {
      rafId.current = null;

      // Re-read the rect only if the cache was invalidated.
      if (!rectRef.current) {
        rectRef.current = node.getBoundingClientRect();
      }
      const rect = rectRef.current;

      node.style.setProperty(
        "--spot-x",
        `${((clientX - rect.left) / rect.width) * 100}%`,
      );
      node.style.setProperty(
        "--spot-y",
        `${((clientY - rect.top) / rect.height) * 100}%`,
      );
    });
  }

  return (
    <div
      ref={nodeRef}
      onPointerMove={handlePointerMove}
      className={cn("fx-spotlight", className)}
    >
      {children}
    </div>
  );
}
