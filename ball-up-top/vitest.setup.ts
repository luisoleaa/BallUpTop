import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// jsdom doesn't implement scrollTo/scrollIntoView -- useBodyScrollLock (used
// by every modal) calls scrollTo on unmount, which would otherwise log a
// "Not implemented" warning for every single modal test.
window.scrollTo = () => {};
window.HTMLElement.prototype.scrollIntoView = () => {};

afterEach(() => {
  cleanup();
});
