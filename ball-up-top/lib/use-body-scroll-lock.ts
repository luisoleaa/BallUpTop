"use client";

import { useEffect } from "react";

// Locks background scroll while a modal is mounted. `overflow: hidden`
// alone doesn't stop touchmove-driven scroll on iOS Safari, so this also
// pins the body via `position: fixed` with its current scroll offset
// negated, restoring both the styles and the scroll position on unmount.
//
// Module-level refcount rather than "capture whatever was already set":
// once the first lock has run, the body is already `position: fixed`, so
// `window.scrollY` reads 0 inside a second, nested caller (e.g.
// CreateListModal opened from AddToListModal) -- applying that straight to
// `top` would snap the backdrop to the top of the page while both modals
// are open. Only the outermost lock/unlock touches the DOM; inner callers
// just bump the refcount.
let lockCount = 0;
let savedScrollY = 0;
let savedStyles: {
  overflow: string;
  position: string;
  top: string;
  width: string;
} | null = null;

export function useBodyScrollLock() {
  useEffect(() => {
    const { body } = document;

    if (lockCount === 0) {
      savedScrollY = window.scrollY;
      savedStyles = {
        overflow: body.style.overflow,
        position: body.style.position,
        top: body.style.top,
        width: body.style.width,
      };
      body.style.overflow = "hidden";
      body.style.position = "fixed";
      body.style.top = `-${savedScrollY}px`;
      body.style.width = "100%";
    }
    lockCount++;

    return () => {
      lockCount--;
      if (lockCount === 0 && savedStyles) {
        body.style.overflow = savedStyles.overflow;
        body.style.position = savedStyles.position;
        body.style.top = savedStyles.top;
        body.style.width = savedStyles.width;
        window.scrollTo(0, savedScrollY);
        savedStyles = null;
      }
    };
  }, []);
}
