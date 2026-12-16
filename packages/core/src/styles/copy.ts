/**
 * Copy Component Styles
 * Read-only field with copy-to-clipboard functionality
 * Extends input styles with copy-specific styling
 */

import { FLAVORS } from "../types/common.js";

/* Flavor rules only set --ty-copy-color (button), --ty-copy-color-hover, and
   --ty-copy-bg-hover (wrapper hover); the base rules below consume them.
   Doubles as the per-instance override API. Fallback flavor `fb` is used
   for custom flavors so missing tokens degrade to neutral. */
const copyFlavor = (f: string, fb?: string) => {
  const c = (s: string) =>
    fb
      ? `var(--ty-color-${f}${s}, var(--ty-color-${fb}${s}))`
      : `var(--ty-color-${f}${s})`;
  const bg = (s: string) =>
    fb
      ? `var(--ty-bg-${f}${s}, var(--ty-bg-${fb}${s}))`
      : `var(--ty-bg-${f}${s})`;
  return `
:host([flavor="${f}"])  { --ty-copy-color: ${c("")}; --ty-copy-color-hover: ${c("-strong")}; --ty-copy-bg-hover: ${bg("-soft")}; }
:host([flavor="${f}+"]) { --ty-copy-color: ${c("-strong")}; --ty-copy-color-hover: ${c("-strong")}; --ty-copy-bg-hover: ${bg("-soft")}; }
:host([flavor="${f}-"]) { --ty-copy-color: ${c("-soft")}; --ty-copy-color-hover: ${c("")}; --ty-copy-bg-hover: ${bg("-soft")}; }
`;
};

/** Rules for one custom (non-built-in) flavor — see utils/flavor-sheet.ts. */
export const copyCustomFlavorCss = (base: string) => copyFlavor(base, "neutral");

export const copyStyles = `
.copy-field-value {
  flex: 1;
  font-size: var(--ty-field-font);
  line-height: var(--ty-field-leading);
  letter-spacing: var(--ty-field-tracking);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  user-select: none;
  padding: 0;
  margin: 0;
  background: transparent;
  border: none;
  /* Field text token, like ty-input's <input>. inherit took the ambient page
     color, so inside a scoped dark block on a light page the value went dark. */
  color: var(--ty-input-color);
  font-family: inherit;
}

/* format="code": the reset above set font-family: inherit on the <code>
   too, so "code" rendered exactly like "text". */
code.copy-field-value {
  font-family: var(--ty-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: calc(var(--ty-field-font) * 0.93);
}

.copy-field-value.multiline {
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 200px;
  overflow-y: auto;
}

/* Keep the copy button pinned to the top-right when content wraps to multiple lines */
.input-wrapper:has(.copy-field-value.multiline) {
  align-items: flex-start;
  padding-top: 8px;
  padding-bottom: 8px;
}

/* Scroll long content instead of clipping with an ellipsis */
.copy-field-value.horizontal-scroll {
  overflow-x: auto;
  overflow-y: hidden;
  text-overflow: clip;
  white-space: nowrap;
}

/* Multiline + horizontal scroll (e.g. code blocks): preserve lines, scroll both axes */
.copy-field-value.multiline.horizontal-scroll {
  white-space: pre;
  word-break: normal;
  overflow-y: auto;
}

/* Hide scrollbars on scrollable value - content still scrolls, chrome stays clean */
.copy-field-value.multiline,
.copy-field-value.horizontal-scroll {
  scrollbar-width: none; /* Firefox */
}
.copy-field-value.multiline::-webkit-scrollbar,
.copy-field-value.horizontal-scroll::-webkit-scrollbar {
  display: none; /* Chrome/Safari */
}

/* Hover state — flavor-soft background (primary by default) */
.input-wrapper:not(.disabled):hover {
  background: var(--ty-copy-bg-hover, var(--ty-bg-primary-soft));
  transition: var(--ty-local-transition, background 0.2s ease);
}

.copy-button {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--ty-field-control);
  height: var(--ty-field-control);
  cursor: pointer;
  border: none;
  background: transparent;
  color: var(--ty-copy-color, var(--ty-text-soft));
  transition: var(--ty-local-transition, color 0.2s ease, transform 0.2s ease);
  padding: 0;
  margin: 0;
}

.copy-button:hover:not(.disabled) {
  color: var(--ty-copy-color-hover, var(--ty-text));
  transform: scale(1.1);
}

.copy-button.success {
  color: var(--ty-color-success);
  animation: copy-feedback 0.3s ease;
}

.copy-button.error {
  color: var(--ty-color-danger);
  animation: copy-feedback 0.3s ease;
}

@keyframes copy-feedback {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.2); }
}

.copy-button svg {
  width: var(--ty-field-icon);
  height: var(--ty-field-icon);
}

.input-wrapper.disabled .copy-button {
  cursor: not-allowed;
  opacity: 0.5;
}

.input-wrapper.disabled {
  cursor: not-allowed;
}

/* Semantic flavors set --copy-*, consumed above */
${FLAVORS.map((f) => copyFlavor(f)).join("")}
`
