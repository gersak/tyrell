/** Date Picker Component Styles */

import { FLAVORS } from "../types/common.js";
import { fieldSizeVars } from "./field-size.js";

/* Flavor rules only set --ty-date-picker-accent (border), -accent-bold
   (hover/focus border), and -ring (focus shadow); the stub base rules
   consume them. Doubles as the per-instance override API. Neutral is
   skipped — the 'default' flavor is the unstyled --ty-date-picker-* chrome.
   Fallback flavor `fb` is used for custom flavors (suffixed tokens fall
   back to the custom base color, then neutral). */
const datePickerFlavor = (f: string, fb?: string, also = "") => {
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
  --ty-date-picker-accent: var(--ty-input-${f}-border, ${c("-soft")});
  --ty-date-picker-accent-bold: ${c("")};
  --ty-date-picker-ring: color-mix(in oklab, ${c("")} 15%, transparent);
}
:host([flavor="${f}+"]) {
  --ty-date-picker-accent: ${c("")};
  --ty-date-picker-accent-bold: ${c("-strong")};
  --ty-date-picker-ring: color-mix(in oklab, ${c("-strong")} 15%, transparent);
}
:host([flavor="${f}-"]) {
  --ty-date-picker-accent: ${c("-faint")};
  --ty-date-picker-accent-bold: ${c("-soft")};
  --ty-date-picker-ring: color-mix(in oklab, ${c("-soft")} 15%, transparent);
}
`;
};

/* An error looks like flavor="danger" whatever the flavor: the same rule,
   so page-level --ty-date-picker-accent* still win. Its (0,3,0) beats every
   flavor rule's (0,2,0), custom ones adopted later included. Nothing is
   written on the host to get there; `error` is matched as the attribute
   TyComponent always reflects it to. Same as ty-input. */
const errorLook = `,\n:host([error]:not([error=""]))`;

/** Rules for one custom (non-built-in) flavor — see utils/flavor-sheet.ts. */
export const datePickerCustomFlavorCss = (base: string) => datePickerFlavor(base, "neutral");

export const datePickerStyles = `
${fieldSizeVars}
:host {
  display: block;
  width: auto;
  /* 200px, but never wider than a narrower container */
  min-width: min(200px, 100%);
  font-family: inherit;

  /* Theming tokens — date-picker stub. Thin shim over --ty-input-*: override
     these to retheme just the date-picker trigger, not other inputs. */
  --ty-date-picker-bg: var(--ty-input-bg);
  --ty-date-picker-color: var(--ty-input-color);
  --ty-date-picker-placeholder: var(--ty-input-placeholder);
  --ty-date-picker-border: var(--ty-input-border);
  --ty-date-picker-border-hover: var(--ty-input-border-hover);
  --ty-date-picker-border-focus: var(--ty-input-border-focus);
  --ty-date-picker-shadow-focus: var(--ty-input-shadow-focus);
  --ty-date-picker-disabled-bg: var(--ty-input-disabled-bg);
  --ty-date-picker-disabled-color: var(--ty-input-disabled-color);
  --ty-date-picker-radius: var(--ty-radius-md);

  /* Theming tokens — calendar popup surface. Shared with ty-calendar /
     ty-calendar-month theming. */
  --ty-calendar-surface-bg: var(--ty-surface-floating);
  --ty-calendar-surface-border: var(--ty-input-border);
  --ty-calendar-surface-shadow: var(--ty-shadow-lg, 0 4px 20px rgba(0, 0, 0, 0.08), 0 1px 3px rgba(0, 0, 0, 0.1));
  --ty-calendar-surface-radius: var(--ty-radius-lg);

  /* Theming tokens — time section */
  --ty-calendar-time-bg: transparent;
  --ty-calendar-time-border: var(--ty-border-faint);
  --ty-calendar-time-label-color: var(--ty-color-neutral);
  --ty-calendar-time-input-color: var(--ty-input-color);
  --ty-calendar-time-placeholder-color: var(--ty-input-placeholder);
  --ty-calendar-time-icon-color: var(--ty-color-neutral-soft);
}

/* Container structure (reuses dropdown patterns) */
.dropdown-container {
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
  color: #ef4444;
  width: 12px;
  height: 12px;
  vertical-align: middle;
  margin-inline-start: 4px;
}

.dropdown-wrapper {
  position: relative;
  display: block;
  width: 100%;
}

.date-picker-stub ::slotted([slot="start"]) {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-inline-end: 0.5rem;
  color: var(--ty-text-soft);
}

.date-picker-stub ::slotted(ty-icon[slot="start"]) {
  width: 1em;
  height: 1em;
}

.date-picker-stub {
  width: 100%;
  cursor: pointer;
  box-sizing: border-box;
  position: relative;
  display: flex;
  align-items: center;
  background: var(--ty-date-picker-bg);
  color: var(--ty-date-picker-color);
  border: 1px solid var(--ty-date-picker-accent, var(--ty-date-picker-border));
  border-radius: var(--ty-date-picker-radius);
  font-family: inherit;
  font-size: var(--ty-field-font);
  font-weight: var(--ty-font-normal);
  line-height: var(--ty-field-leading);
  min-height: var(--ty-field-height);
  padding: 0 var(--ty-field-pad-x);
  padding-inline-end: calc(var(--ty-field-pad-x) + 1rem + var(--ty-field-pad-x));
  transition: var(--ty-transition-all), opacity 0.2s ease;
  outline: none;
}

/* Room for the clear button too, so the text ellipsizes before it */
.date-picker-stub:has(.stub-clear) {
  padding-inline-end: calc(var(--ty-field-pad-x) + 2rem + var(--ty-spacing-1) + var(--ty-field-pad-x));
}

.date-picker-stub:hover:not([disabled]):not(.open) {
  border-color: var(--ty-date-picker-accent-bold, var(--ty-date-picker-border-hover));
}

.date-picker-stub[disabled] {
  background-color: var(--ty-date-picker-disabled-bg);
  color: var(--ty-date-picker-disabled-color);
  cursor: not-allowed;
  opacity: 0.6;
}

.date-picker-stub:focus,
.date-picker-stub.open {
  border-color: var(--ty-date-picker-accent-bold, var(--ty-date-picker-border-focus));
  box-shadow: 0 0 0 3px var(--ty-date-picker-ring, var(--ty-date-picker-shadow-focus));
}

/* Flavor variants — set --ty-date-picker-accent*, consumed by the stub rules above */
${FLAVORS.filter((f) => f !== "neutral").map((f) => datePickerFlavor(f, undefined, f === "danger" ? errorLook : "")).join("")}

/* Error line + state — same as ty-input's */
.error-message {
  font-size: var(--ty-font-xs);
  line-height: var(--ty-leading-xs);
  letter-spacing: var(--ty-tracking-xs);
  color: var(--ty-color-danger);
  margin-top: 4px;
  padding-inline-start: var(--ty-field-outer-pad-x);
}

/* Border, hover, focus ring and icon: the danger accent errorLook sets.
   Disabled keeps its own background, as on flavor="danger". */
.date-picker-stub.error:not([disabled]) {
  background: var(--ty-bg-danger-soft);
}

.stub-text {
  flex: 1;
  min-width: 0;
  /* Direction from the text itself: an English placeholder keeps its
     ellipsis at the end in RTL */
  unicode-bidi: plaintext;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  user-select: none;
  color: inherit;
  pointer-events: none;
}

/* plaintext would align LTR text left; keep it on the field's start edge */
:host(:dir(rtl)) .stub-text {
  text-align: right;
}

.stub-text.placeholder {
  color: var(--ty-date-picker-placeholder);
}

.stub-icons {
  display: flex;
  align-items: center;
  gap: var(--ty-spacing-1);
  position: absolute;
  inset-inline-end: var(--ty-spacing-3);
  top: 50%;
  transform: translateY(-50%);
  height: 1rem;
  pointer-events: none;
  z-index: 2;
}

.stub-clear {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1rem;
  height: 1rem;
  padding: 0;
  border: none;
  background: none;
  color: var(--ty-color-neutral-soft);
  cursor: pointer;
  border-radius: var(--ty-radius-sm);
  transition: var(--ty-local-transition, all 0.15s ease);
  pointer-events: auto;
}

.stub-clear:hover {
  /* Clear is a destructive utility action, not the field's semantic flavor
     — it stays neutral at rest and always warns danger-red on hover,
     regardless of the field's own flavor. (--ty-color-negative/
     --ty-bg-negative-faint used here previously don't exist as tokens —
     this silently fell back to unstyled inherited color.) */
  color: var(--ty-color-danger);
  background-color: var(--ty-bg-danger-soft);
}

.stub-arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1rem;
  height: 1rem;
  color: var(--ty-date-picker-accent, var(--ty-color-neutral-soft));
}

.date-picker-stub:hover .stub-arrow {
  color: var(--ty-date-picker-accent-bold, var(--ty-color-neutral));
}

.date-picker-stub:focus .stub-arrow,
.date-picker-stub.open .stub-arrow {
  color: var(--ty-date-picker-accent-bold, var(--ty-date-picker-border-focus));
}

/* Calendar dialog (showModal positioning system) */
.calendar-dialog {
  position: fixed;
  /* The UA dialog/popover rule sets inset-inline-end: 0, which is right: 0 in RTL
     and would win over left. Position from top/left only. */
  right: auto;
  bottom: auto;
  flex-direction: column;
  max-width: 90vw;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  box-sizing: border-box;
  padding: var(--ty-date-picker-padding, 8px);

  opacity: 0;
  /* Entrance motion uses the individual scale/translate properties so it
     composes with the collision-shift transform below (they apply first). */
  scale: 0.96;
  translate: 0 -6px;
  transform-origin: top center;
  transition:
    opacity var(--ty-popup-duration, 180ms) var(--ty-popup-ease, cubic-bezier(0.34, 1.56, 0.64, 1)),
    scale var(--ty-popup-duration, 180ms) var(--ty-popup-ease, cubic-bezier(0.34, 1.56, 0.64, 1)),
    translate var(--ty-popup-duration, 180ms) var(--ty-popup-ease, cubic-bezier(0.34, 1.56, 0.64, 1));

  transform: translate(var(--ty-date-picker-offset-x, 0px), var(--ty-date-picker-offset-y, 0px));
  top: -1000px;
  left: -1000px;
}

.calendar-dialog.position-below {
  left: var(--ty-date-picker-x, auto);
  top: var(--ty-date-picker-y, auto);
}

.calendar-dialog.position-above {
  left: var(--ty-date-picker-x, auto);
  bottom: var(--ty-date-picker-y, auto);
  top: auto;
  flex-direction: column-reverse;
  translate: 0 6px;
  transform-origin: bottom center;
}

.calendar-dialog.open {
  opacity: 1;
  scale: 1;
  translate: 0 0;
}

/* First-frame "from" values — see select-base.ts: transitions can't start on
   an element that was display:none last frame; @starting-style fixes that. */
@starting-style {
  .calendar-dialog.open {
    opacity: 0;
    scale: 0.96;
    translate: 0 -6px;
  }

  .calendar-dialog.open.position-above {
    translate: 0 6px;
  }
}

.calendar-dialog::backdrop {
  background: transparent
}

.calendar-content {
  background-color: var(--ty-calendar-surface-bg);
  border: 1px solid var(--ty-calendar-surface-border);
  border-radius: var(--ty-calendar-surface-radius);
  box-shadow: var(--ty-calendar-surface-shadow);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
}

/* Native input is invisible — used only to trigger the OS picker */
.native-date-input {
  position: absolute;
  inset: 0;
  opacity: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: none;
  cursor: pointer;
  z-index: 1;
}

.native-date-input::-webkit-calendar-picker-indicator {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  cursor: pointer;
}

.time-section {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  width: 100%;
  box-sizing: border-box;
  padding: 0.75rem 1rem 0.875rem;
  border-top: 1px solid var(--ty-calendar-time-border);
  background-color: var(--ty-calendar-time-bg);
}

.time-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.time-label {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: var(--ty-font-sm);
  font-weight: 500;
  color: var(--ty-calendar-time-label-color);
}

.time-icon {
  display: flex;
  color: var(--ty-calendar-time-icon-color);
  width: 1rem;
  height: 1rem;
}

.time-fields {
  /* Clock times read HH : MM in RTL locales too */
  direction: ltr;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.time-colon {
  font-weight: 600;
  color: var(--ty-calendar-time-label-color);
}

.time-input {
  width: 2.75rem;
  height: 2.125rem;
  box-sizing: border-box;
  border: 1px solid var(--ty-input-border);
  border-radius: var(--ty-radius-md, 0.5rem);
  background: var(--ty-input-bg);
  color: var(--ty-calendar-time-input-color);
  font-family: inherit;
  font-size: var(--ty-font-base, 0.9375rem);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  text-align: center;
  padding: 0;
  outline: none;
  caret-color: transparent;
  transition: var(--ty-transition-all);
}

.time-input::selection {
  background: var(--ty-bg-primary-soft, var(--ty-bg-primary));
}

.time-input:hover {
  border-color: var(--ty-input-border-hover, var(--ty-input-border));
}

.time-input:focus {
  border-color: var(--ty-input-border-focus);
  box-shadow: 0 0 0 3px var(--ty-input-shadow-focus);
}

.time-summary {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: var(--ty-font-xs, 0.75rem);
  color: var(--ty-calendar-time-label-color);
}

.time-summary-iso {
  direction: ltr;
  unicode-bidi: isolate;
  font-family: var(--ty-font-mono, ui-monospace, SFMono-Regular, monospace);
  color: var(--ty-calendar-time-placeholder-color);
}
`;
