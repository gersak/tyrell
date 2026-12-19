/**
 * Switch Component Styles
 * Track + thumb visual, ARIA role="switch".
 *
 * Reuses input-container/error-message rules from input styles for label
 * and error layout consistency.
 */

import { FLAVORS } from "../types/common.js";
import { inputStyles } from "./input.js";

/* Flavor rules only set --ty-switch-track; the single checked-state rule below
   consumes it. The var doubles as the per-instance override API:
   `ty-switch { --ty-switch-track: … }` (outer-document host rules beat :host).
   Optional fallback flavor `fb` is used for custom flavors so missing
   tokens degrade to neutral instead of an unstyled track. */
const switchFlavor = (f: string, fb?: string) => {
  const tok = (s: string) =>
    fb
      ? `var(--ty-color-${f}${s}, var(--ty-color-${fb}${s}))`
      : `var(--ty-color-${f}${s})`;
  return `
:host([flavor="${f}"])  { --ty-switch-track: ${tok("")}; }
:host([flavor="${f}+"]) { --ty-switch-track: ${tok("-strong")}; }
:host([flavor="${f}-"]) { --ty-switch-track: ${tok("-soft")}; }
`;
};

/** Rules for one custom (non-built-in) flavor — see utils/flavor-sheet.ts. */
export const switchCustomFlavorCss = (base: string) => switchFlavor(base, "neutral");

export const switchStyles = `
${inputStyles}

/* Override input's :host so the switch sizes to its visual */
:host {
  display: inline-flex;
  width: auto;
  /* Exactly one line box of the surrounding text, the visual centered in
     it; a bigger one overhangs the line equally above and below instead of
     growing it (same as ty-checkbox). */
  height: 1.25em;
  height: 1lh;
  align-items: center;
  vertical-align: baseline;
  overflow: visible;
}

/* Zero-width text strut: the host gets the surrounding text's baseline, so
   inline its line box coincides with the text's. */
:host::before {
  content: "\\200b";
  width: 0;
}

/* The switch container is just the visual */
.switch-container {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  cursor: pointer;
  user-select: none;
  outline: none;
}

.switch-container.disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

/* Keyboard focus ring — .focused is toggled by the component (not
   :focus-visible: Chromium matches that when a <label> click focuses it). */
.switch-container.focused .switch-track {
  box-shadow: 0 0 0 3px var(--ty-input-shadow-focus);
}

.switch-track {
  position: relative;
  flex-shrink: 0;
  width: 36px;
  height: 20px;
  border-radius: var(--ty-radius-full, 999px);
  background: var(--ty-color-neutral-soft, var(--ty-input-border));
  transition: var(--ty-local-transition, background-color 0.18s ease-in-out);
  box-sizing: border-box;
}

:host(:dir(rtl)) { --ty-local-dir: -1; }

.switch-thumb {
  position: absolute;
  top: 2px;
  inset-inline-start: 2px;
  width: 16px;
  height: 16px;
  border-radius: min(50%, var(--ty-radius-full, 50%));
  background: white;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  transition: var(--ty-local-transition, transform 0.18s ease-in-out, background-color 0.18s ease-in-out);
}

/* Default (no flavor attribute) is primary — defaults don't reflect to the
   host attribute, so the base rule's fallback carries the default look. */
.switch-container[aria-checked="true"] .switch-track {
  background: var(--ty-switch-track, var(--ty-color-primary));
}

.switch-container[aria-checked="true"] .switch-thumb {
  transform: translateX(calc(16px * var(--ty-local-dir, 1)));
}

.switch-container.xs .switch-track { width: 26px; height: 14px; }
.switch-container.xs .switch-thumb { width: 10px; height: 10px; }
.switch-container.xs[aria-checked="true"] .switch-thumb { transform: translateX(calc(12px * var(--ty-local-dir, 1))); }

.switch-container.sm .switch-track { width: 30px; height: 16px; }
.switch-container.sm .switch-thumb { width: 12px; height: 12px; }
.switch-container.sm[aria-checked="true"] .switch-thumb { transform: translateX(calc(14px * var(--ty-local-dir, 1))); }

/* md is default — already set above */

.switch-container.lg .switch-track { width: 44px; height: 24px; }
.switch-container.lg .switch-thumb { width: 20px; height: 20px; }
.switch-container.lg[aria-checked="true"] .switch-thumb { transform: translateX(calc(20px * var(--ty-local-dir, 1))); }

.switch-container.xl .switch-track { width: 52px; height: 28px; }
.switch-container.xl .switch-thumb { width: 24px; height: 24px; }
.switch-container.xl[aria-checked="true"] .switch-thumb { transform: translateX(calc(24px * var(--ty-local-dir, 1))); }

/* Flavor variants set --ty-switch-track, consumed above */
${FLAVORS.map((f) => switchFlavor(f)).join("")}

`;
