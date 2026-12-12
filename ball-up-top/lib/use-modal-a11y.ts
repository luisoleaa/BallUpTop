"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Every panel's markup puts its "Close" (X) button first in DOM order, ahead
// of the actual form controls -- landing initial focus there would make a
// keyboard/screen-reader user tab past it on every open just to reach the
// control the modal exists for. data-modal-initial-focus-skip excludes it
// from the initial-focus pick only; it's still a normal stop in the Tab trap.
const INITIAL_FOCUS_SKIP_ATTR = "data-modal-initial-focus-skip";

// Stack of currently-open modal panels, most-recently-opened last. AddToListModal
// can open CreateListModal on top of itself (see useBodyScrollLock's comment on
// the same nesting case) -- without this, both modals' Escape/Tab handlers would
// fire on every keypress in registration order, so the *outer* modal would
// swallow Escape and steal Tab focus back from the one actually on screen.
const activeModals: HTMLElement[] = [];

// Shared focus-trap/Escape-to-close behavior for RateModal, CreateListModal,
// and AddToListModal -- each renders its own overlay+panel markup (no shared
// Dialog component in this codebase), but all three need the same a11y
// wiring, so it lives here once instead of duplicated three times. Panel
// needs `tabIndex={-1}` so it's a valid focus target when it has no
// focusable children yet (e.g. CreateListModal's title input hasn't
// mounted-focused on the very first frame).
export function useModalA11y(
  panelRef: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    activeModals.push(panel);
    const previouslyFocused = document.activeElement as HTMLElement | null;

    const first =
      panel.querySelector<HTMLElement>(
        `${FOCUSABLE_SELECTOR}:not([${INITIAL_FOCUS_SKIP_ATTR}])`,
      ) ?? panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    (first ?? panel).focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (activeModals[activeModals.length - 1] !== panel) return;

      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;

      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusable.length === 0) return;

      const firstEl = focusable[0];
      const lastEl = focusable[focusable.length - 1];

      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      const idx = activeModals.indexOf(panel);
      if (idx !== -1) activeModals.splice(idx, 1);
      previouslyFocused?.focus();
    };
  }, [panelRef]);
}
