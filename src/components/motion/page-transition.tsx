"use client";

import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Remounts route content whenever the path changes so every navigation
 * fades in with the shared `fx-page` entrance. The wrapper mimics the
 * body's flex-column behaviour so flex-1 children keep working.
 *
 * The pathname read lives in its own leaf behind `<Suspense>` (required by
 * Cache Components on routes with dynamic params), but the page content
 * deliberately stays *outside* that boundary. Rendering the children as the
 * boundary's fallback used to put a complete copy of the page in the HTML
 * and then swap in a second copy after hydration: a whole-page remount that
 * destroyed the hero `<h1>` node, restarted every entrance animation and
 * held LCP hostage until hydration finished.
 *
 * The first observed pathname only seeds the counter, so hydration never
 * changes the key; later navigations bump it and replay the transition.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const [transition, setTransition] = useState(0);

  return (
    <>
      <Suspense fallback={null}>
        <PathnameSignal onRouteChange={setTransition} />
      </Suspense>
      <div key={transition} className="fx-page flex flex-1 flex-col">
        {children}
      </div>
    </>
  );
}

function PathnameSignal({
  onRouteChange,
}: {
  onRouteChange: React.Dispatch<React.SetStateAction<number>>;
}) {
  const pathname = usePathname();
  const observed = useRef<string | null>(null);

  // Layout timing so the key flips before the browser paints the incoming
  // route — otherwise the new page would paint once and then restart.
  useIsomorphicLayoutEffect(() => {
    if (observed.current === null) {
      observed.current = pathname;
      return;
    }
    if (observed.current !== pathname) {
      observed.current = pathname;
      onRouteChange((count) => count + 1);
    }
  }, [pathname, onRouteChange]);

  return null;
}

// `useLayoutEffect` warns during SSR; the signal only ever renders on the
// client, so the server falls back to an effect that never runs anyway.
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;
