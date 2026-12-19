/** Tag Component Styles */

import { FLAVORS } from '../types/common.js'

/* Neutral maps to text/border tokens instead of flavor tokens, so it is
   written out by hand in the template below. */
const COLOR_FLAVORS = FLAVORS.filter((f) => f !== 'neutral')

const tagFlavor = (f: string) => `
:host([flavor="${f}"]) {
  --ty-tag-bg: var(--ty-bg-${f});
  --ty-tag-color: var(--ty-color-${f});
  --ty-tag-border-color: var(--ty-border-${f});
}
:host([flavor="${f}+"]) {
  --ty-tag-bg: var(--ty-bg-${f}-bold);
  --ty-tag-color: var(--ty-color-${f}-strong);
  --ty-tag-border-color: var(--ty-color-${f});
}
:host([flavor="${f}-"]) {
  --ty-tag-bg: var(--ty-bg-${f}-soft);
  --ty-tag-color: var(--ty-color-${f});
  --ty-tag-border-color: var(--ty-border-${f});
}
:host([flavor="${f}"]) .tag-container[tabindex]:hover,
:host([flavor="${f}+"]) .tag-container[tabindex]:hover,
:host([flavor="${f}-"]) .tag-container[tabindex]:hover {
  background: var(--ty-bg-${f}-bold);
}
:host([flavor="${f}"]) .tag-container[tabindex]:focus,
:host([flavor="${f}+"]) .tag-container[tabindex]:focus,
:host([flavor="${f}-"]) .tag-container[tabindex]:focus {
  box-shadow: 0 0 0 3px var(--ty-color-${f}-faint);
}
`

export const tagStyles = `
/* Hug the content in every context: inline-flex keeps block flow from
   stretching the pill, and a non-auto width stops flex columns and grid cells
   from stretching it (stretch only applies to auto-sized items). An outer
   width (e.g. w-full) still wins over :host. */
:host {
  display: inline-flex;
  width: fit-content;
  max-width: 100%;
}

/* filtered-out: left out by a ty-select search (as an option) */
:host([hidden]),
:host([filtered-out]) {
  display: none !important;
}

.tag-container {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--ty-spacing-1);
  border-radius: var(--ty-radius-full);
  /* Mode-flipped weight dial (tyrell.css): 440 light / 400 dark. Chips are
     labels, not actions — they run lighter than buttons. Override with
     --ty-weight-label at any scope. */
  font-weight: var(--ty-weight-label, 440);
  text-align: center;
  white-space: nowrap;
  user-select: none;
  box-sizing: border-box;

  /* The base block is the sm rung (DEFAULT_SIZE): a tag left at its default
     never gets a size attribute, so [size="sm"] could not match it. 24px,
     then even +4 steps for the other sizes. */
  padding: 0 var(--ty-spacing-2);                 /* 0 8px */
  font-size: var(--ty-font-xs);                   /* 12px */
  line-height: var(--ty-leading-xs);
  letter-spacing: var(--ty-tracking-xs);
  min-height: 24px;

  transition: var(--ty-transition-all);

  /* Colors via custom properties — override on :host for full control */
  background: var(--ty-tag-bg, transparent);
  color: var(--ty-tag-color, var(--ty-text));
  border: 1px solid;
  border-color: var(--ty-tag-border-color, var(--ty-border));
}

:host([no-pill]) .tag-container {
  border-radius: var(--ty-radius-md);
  /* 6px instead of full pill */
}

/* Tags with a value are clickable */
:host([value]) .tag-container:not([aria-disabled="true"]) {
  cursor: pointer;
}

.tag-container[tabindex]:not([aria-disabled="true"]):hover {
  background: var(--ty-bg-neutral-soft);
  transform: translateY(-1px);
  box-shadow: var(--ty-shadow-sm);
}

.tag-container[tabindex]:not([aria-disabled="true"]):active {
  transform: translateY(0);
  box-shadow: var(--ty-shadow-sm);
}

.tag-container[tabindex]:focus {
  outline: none;
}

.tag-container[aria-disabled="true"] {
  opacity: 0.6;
  cursor: not-allowed;
  pointer-events: none;
}

.tag-start,
.tag-content,
.tag-end {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.tag-content {
  flex: 1;
  min-width: 0;
}

.tag-dismiss {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  background: none;
  border: none;
  color: currentColor;
  cursor: pointer;
  border-radius: var(--ty-radius-full);
  transition: var(--ty-transition-all);
  opacity: 0.7;
  flex-shrink: 0;
  /* sm rung, like the container */
  width: var(--ty-spacing-3);
  height: var(--ty-spacing-3);
  margin-inline-start: var(--ty-spacing-2);
}

.tag-dismiss:hover {
  opacity: 1;
  background: rgba(0, 0, 0, 0.1);
}

.tag-dismiss svg {
  width: 100%;
  height: 100%;
}

:host([size="xs"]) .tag-container {
  padding: 0 0.375rem;                            /* 0 6px */
  font-size: var(--ty-font-xs);                   /* 12px */
  line-height: var(--ty-leading-xs);
  letter-spacing: var(--ty-tracking-xs);
  min-height: 20px;
}

:host([size="xs"]) .tag-dismiss {
  width: var(--ty-spacing-3);
  height: var(--ty-spacing-3);
  margin-inline-start: var(--ty-spacing-2);
}

/* sm is the base block above — no explicit [size="sm"] selector needed */

:host([size="md"]) .tag-container {
  padding: 0 0.625rem;                            /* 0 10px */
  min-height: 28px;
}

:host([size="md"]) .tag-dismiss {
  width: var(--ty-spacing-4);
  height: var(--ty-spacing-4);
  margin-inline-start: 0;
}

:host([size="lg"]) .tag-container {
  padding: 0 var(--ty-spacing-3);                 /* 0 12px */
  font-size: var(--ty-font-sm);                   /* 14px */
  line-height: var(--ty-leading-sm);              /* 21px */
  letter-spacing: var(--ty-tracking-sm);          /* -0.013em */
  min-height: 32px;
}

:host([size="lg"]) .tag-dismiss {
  width: var(--ty-spacing-5);
  height: var(--ty-spacing-5);
  margin-inline-start: var(--ty-spacing-4);
}

:host([size="xl"]) .tag-container {
  padding: 0 0.875rem;                            /* 0 14px */
  font-size: var(--ty-font-sm);                   /* 14px */
  line-height: var(--ty-leading-sm);              /* 21px */
  letter-spacing: var(--ty-tracking-sm);          /* -0.013em */
  min-height: 36px;
}

:host([size="xl"]) .tag-dismiss {
  width: var(--ty-spacing-5);
  height: var(--ty-spacing-5);
  margin-inline-start: var(--ty-spacing-4);
}

/* Each flavor sets --ty-tag-bg / --ty-tag-color / --ty-tag-border-color on :host.
   Append '+' to flavor for a stronger shade (mild background, strong color),
   or '-' for a softer shade (soft background, base color).
   Generated per flavor above; neutral diverges (text/border tokens) and
   stays hand-written below. */

${COLOR_FLAVORS.map(tagFlavor).join('')}
:host([flavor="neutral"]) {
  --ty-tag-color: var(--ty-text-bold);
  --ty-tag-bg: var(--ty-bg-neutral-soft);
  --ty-tag-border-color: var(--ty-border-bold);
}

:host([flavor="neutral+"]) {
  --ty-tag-bg: var(--ty-bg-neutral-bold);
  --ty-tag-color: var(--ty-text-bold);
  --ty-tag-border-color: var(--ty-border-strong);
}
:host([flavor="neutral-"]) {
  --ty-tag-bg: var(--ty-bg-neutral-soft);
  --ty-tag-color: var(--ty-text-soft);
  --ty-tag-border-color: var(--ty-border);
}
:host([flavor="neutral"]) .tag-container[tabindex]:hover,
:host([flavor="neutral+"]) .tag-container[tabindex]:hover,
:host([flavor="neutral-"]) .tag-container[tabindex]:hover {
  background: var(--ty-bg-neutral-soft);
}
:host([flavor="neutral"]) .tag-container[tabindex]:focus,
:host([flavor="neutral+"]) .tag-container[tabindex]:focus,
:host([flavor="neutral-"]) .tag-container[tabindex]:focus {
  box-shadow: 0 0 0 3px var(--ty-border-soft);
}

.tag-start ::slotted(*),
.tag-content ::slotted(*),
.tag-end ::slotted(*) {
  display: flex;
  align-items: center;
}

.tag-start ::slotted(ty-icon),
.tag-end ::slotted(ty-icon) {
  width: 1em;
  height: 1em;
  flex-shrink: 0;
}

.tag-end ::slotted(.count) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: var(--ty-spacing-6);
  /* 24px */
  height: var(--ty-spacing-5);
  /* 20px */
  padding: 0 var(--ty-spacing-2);
  /* 0 8px */
  background: rgba(0, 0, 0, 0.1);
  border-radius: var(--ty-radius-full);
  font-size: var(--ty-font-xs);
  font-weight: var(--ty-font-semibold);
  line-height: var(--ty-line-height-none);
  flex-shrink: 0;
}

.tag-content {
  overflow: hidden;
  text-overflow: ellipsis;
}

:host([data-type="user"]) .tag-container {
  min-width: var(--ty-spacing-20);
  /* 80px for user tags */
}

/* Dark mode is handled automatically by the centralized variables */
`;
