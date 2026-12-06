import React, { useEffect, useRef } from "react";

interface ResponsiveDisclosureProps {
  children: React.ReactNode;
  summary: React.ReactNode;
  label: string;
  className?: string;
  summaryClassName?: string;
  testId?: string;
  dismissOnOutside?: boolean;
}

/** One set of content nodes: disclosed on phones, always open on larger screens. */
export function ResponsiveDisclosure({
  children,
  summary,
  label,
  className,
  summaryClassName,
  testId,
  dismissOnOutside = false,
}: ResponsiveDisclosureProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const summaryRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 640px)");
    const sync = () => {
      if (detailsRef.current) detailsRef.current.open = media.matches;
    };
    sync();
    media.addEventListener("change", sync);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || media.matches || !detailsRef.current?.open) return;
      if (!detailsRef.current.contains(document.activeElement)) return;
      // A portalled dialog owns its own Escape and focus restoration.
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      detailsRef.current.open = false;
      summaryRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const details = detailsRef.current;
      if (!dismissOnOutside || media.matches || !details?.open) return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      if (event.target instanceof Node && !details.contains(event.target)) {
        const focusWasInside = details.contains(document.activeElement);
        details.open = false;
        if (focusWasInside) summaryRef.current?.focus();
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      const details = detailsRef.current;
      if (!dismissOnOutside || media.matches || !details?.open) return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      if (event.target instanceof Node && !details.contains(event.target)) details.open = false;
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      media.removeEventListener("change", sync);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [dismissOnOutside]);

  return (
    <details ref={detailsRef} className={className}>
      <summary ref={summaryRef} aria-label={label} className={summaryClassName} data-testid={testId}>
        {summary}
      </summary>
      {children}
    </details>
  );
}
