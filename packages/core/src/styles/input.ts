/** Input Component Styles */

import { FLAVORS } from "../types/common.js";
import { fieldSizeVars } from "./field-size.js";

/* Flavor rules only set --ty-input-accent (border), --ty-input-accent-bold
   (hover/focus border), and --ty-input-ring (focus shadow); the wrapper base
   rules consume them. They double as the per-instance override API:
   `ty-input { --ty-input-accent: … }`. Neutral is skipped — it IS the default
   chrome (--ty-input-* tokens).

   Fallback flavor `fb` is used for custom flavors: suffixed tokens fall
   back to the custom base color first (a flavor defining only
   --ty-color-X still gets sensible hover/focus), then to neutral.

   Emphasis ladder mirrors the neutral chrome (faint rest → soft hover →
   focus + ring): a flavored field rests on its -soft shade and only
   escalates to the full color on hover/focus — a resting field shouldn't
   shout its full-saturation border (tones shift the whole ladder). */
const inputFlavor = (f: string, fb?: string, also = "") => {
  const c = (s: string) =>
    fb
      ? s
        ? `var(--ty-color-${f}${s}, var(--ty-color-${f}, var(--ty-color-${fb}${s})))`
        : `var(--ty-color-${f}, var(--ty-color-${fb}))`
      : s
        ? `var(--ty-color-${f}${s}, var(--ty-color-${f}))`
        : `var(--ty-color-${f})`;
  return `
:host([flavor="${f}"])${also} {
  --ty-input-accent: var(--ty-input-${f}-border, ${c("-soft")});
  --ty-input-accent-bold: ${c("")};
  --ty-input-ring: color-mix(in oklab, ${c("")} 15%, transparent);
}
:host([flavor="${f}+"]) {
  --ty-input-accent: ${c("")};
  --ty-input-accent-bold: ${c("-strong")};
  --ty-input-ring: color-mix(in oklab, ${c("-strong")} 15%, transparent);
}
:host([flavor="${f}-"]) {
  --ty-input-accent: ${c("-faint")};
  --ty-input-accent-bold: ${c("-soft")};
  --ty-input-ring: color-mix(in oklab, ${c("-soft")} 15%, transparent);
}
`;
};

/* An error looks like flavor="danger" whatever the flavor: the same rule,
   so page-level --ty-input-accent* still win. Its (0,3,0) beats every flavor
   rule's (0,2,0), custom ones adopted later included. Nothing is written on
   the host to get there; `error` is matched as the attribute TyComponent
   always reflects it to. */
const errorLook = `,\n:host([error]:not([error=""]))`;

/** Rules for one custom (non-built-in) flavor — see utils/flavor-sheet.ts. */
export const inputCustomFlavorCss = (base: string) => inputFlavor(base, "neutral");

const LTR_TYPES = ["email", "url", "tel", "number", "currency", "percent", "compact"];

export const inputStyles = `
${fieldSizeVars}
:host {
  display: block;
  font-family: inherit;
  width: 100%;
}

.input-container {
  display: flex;
  flex-direction: column;
  width: 100%;
  box-sizing: border-box;
}

.ty-field-label {
  font-size: var(--ty-field-label-font);
  line-height: var(--ty-field-label-leading);
  letter-spacing: var(--ty-tracking-sm);
  font-weight: var(--ty-font-medium);
  color: var(--ty-label-color);
  margin-bottom: var(--ty-field-label-gap);
  padding-inline-start: var(--ty-field-outer-pad-x);
  display: flex;
  align-items: center;
}

.required-icon {
  display: inline-flex;
  align-items: center;
  color: var(--ty-color-danger);
  width: 12px;
  height: 12px;
  margin-inline-start: 4px;
  vertical-align: middle;
}

.required-icon svg {
  width: 100%;
  height: 100%;
}

.input-wrapper {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--ty-input-accent, var(--ty-input-border));
  border-radius: var(--ty-radius-base);
  background: var(--ty-input-bg);
  transition: var(--ty-local-transition, all 0.15s ease-in-out);

  min-height: var(--ty-field-height);
  padding: 0 var(--ty-field-pad-x);
}

/* Wrapper states — --ty-input-accent* are set by the flavor rules below;
   without a flavor attribute they're unset and the default look reads the
   --ty-input-* tokens directly (set one on the element to restyle it). */
/* :not(.focused) — hover must never override focus. Without the guard this
   rule out-ranks .focused by specificity, so hovering a FOCUSED unflavored
   input swapped its primary focus border for the dimmer neutral hover
   border (focus ring stayed, border dimmed — read as a glitch). Same
   pattern as date-picker's :hover:not(.open). */
.input-wrapper:hover:not(.disabled):not(.focused) {
  border-color: var(--ty-input-accent-bold, var(--ty-input-border-hover));
}

.input-wrapper.focused {
  border-color: var(--ty-input-accent-bold, var(--ty-input-border-focus));
  box-shadow: 0 0 0 3px var(--ty-input-ring, var(--ty-input-shadow-focus));
}

.input-wrapper.disabled {
  cursor: not-allowed;
  opacity: 0.5;
  background: var(--ty-input-disabled-bg);
  border-color: var(--ty-input-disabled-border);
}

::slotted([slot="start"]),
::slotted([slot="end"]) {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--ty-text-soft);
}

/* Password reveal toggle (rendered for type="password") */
.password-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 1.25rem;
  height: 1.25rem;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
  color: var(--ty-input-placeholder);
  transition: var(--ty-local-transition, color 0.15s ease-in-out);
}
.password-toggle:hover {
  color: var(--ty-input-color);
}
.password-toggle:focus-visible {
  outline: 2px solid var(--ty-input-accent, var(--ty-color-primary));
  outline-offset: 2px;
  border-radius: 2px;
}
.password-toggle svg {
  width: 1rem;
  height: 1rem;
}

::slotted(ty-icon) {
  width: 1em;
  height: 1em;
  flex-shrink: 0;
}

.error-message {
  font-size: var(--ty-font-xs);
  line-height: var(--ty-leading-xs);
  letter-spacing: var(--ty-tracking-xs);
  color: var(--ty-color-danger);
  margin-top: 4px;
  padding-inline-start: var(--ty-field-outer-pad-x);
}

/* Border, hover and focus ring: the danger accent errorLook sets (below).
   Disabled keeps its own background, as on flavor="danger". */
.input-wrapper.error:not(.disabled) {
  background: var(--ty-bg-danger-soft);
}

input {
  flex: 1;
  min-width: 0;
  box-sizing: border-box;
  border: none;
  outline: none;
  background: transparent;
  color: var(--ty-input-color);
  font-family: inherit;
  font-size: var(--ty-field-font);
  line-height: var(--ty-field-leading);
  letter-spacing: var(--ty-field-tracking);
  font-weight: var(--ty-font-normal);
  padding: 0;
  margin: 0;
}

/* Emails, URLs, phone numbers and numbers read left to right in any page:
   an RTL field keeps their characters in order (ada@x, not @ada x), still
   aligned to the field's start. plaintext lets an RTL placeholder stay RTL. */
${LTR_TYPES.map((t) => `:host([type="${t}"]) input`).join(",\n")} {
  direction: ltr;
  unicode-bidi: plaintext;
}
${LTR_TYPES.map((t) => `:host([type="${t}"]:dir(rtl)) input`).join(",\n")} {
  text-align: right;
}

/* Remove number input spinner arrows */
input[type="number"]::-webkit-outer-spin-button,
input[type="number"]::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

input[type="number"] {
  -moz-appearance: textfield;
}

input:disabled {
  cursor: not-allowed;
  color: var(--ty-input-disabled-color);
}

input::placeholder {
  color: var(--ty-input-placeholder);
  font-weight: 400;
}

/* Semantic flavor modifiers set --ty-input-accent*, consumed above */
${FLAVORS.filter((f) => f !== "neutral").map((f) => inputFlavor(f, undefined, f === "danger" ? errorLook : "")).join("")}

input:focus-visible {
  outline: none;
}

@media (prefers-contrast: high) {
  .input-wrapper {
    border-width: 2px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .input-wrapper {
    transition: none;
  }
}
`
