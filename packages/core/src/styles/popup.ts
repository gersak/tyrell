/**
 * Popup Component Styles
 * 
 * Popup component with dropdown-like behavior and tooltip positioning.
 * Uses dialog element for top layer rendering like dropdown and date-picker.
 */

export const popupStyles = `
.popup-dialog {
  position: fixed;
  top: 0;
  left: 0;
  /* The UA dialog/popover rule sets inset-inline-end: 0, which is right: 0 in RTL
     and would win over left. Position from top/left only. */
  right: auto;
  bottom: auto;

  /* Reset dialog defaults */
  margin: 0;
  border: none;
  background: transparent;
  max-width: none;
  max-height: none;

  /* Shadow infrastructure - provide space for user shadows */
  padding: var(--ty-popup-padding, 16px);

  /* Hidden by default - even when [open] (for positioning phase) */
  visibility: hidden;
  opacity: 0;
  /* NO TRANSFORM here - apply only when animating to avoid measurement errors! */

  transition:
    opacity var(--ty-popup-duration, 180ms) var(--ty-popup-ease, cubic-bezier(0.34, 1.56, 0.64, 1)),
    visibility var(--ty-popup-duration, 180ms) var(--ty-popup-ease, cubic-bezier(0.34, 1.56, 0.64, 1)),
    transform var(--ty-popup-duration, 180ms) var(--ty-popup-ease, cubic-bezier(0.34, 1.56, 0.64, 1));

  /* Prevent interactions when hidden */
  pointer-events: none;

  /* Focused on open when the content has nothing to focus: not a control */
  outline: none;
}

/* Apply position variables only when position is calculated (like dropdown) */
.popup-dialog.position-calculated {
  top: var(--ty-popup-y, 0px);
  left: var(--ty-popup-x, 0px);
}

/* Entrance prep (right before .open): scale + a short slide from the anchor
   side. data-side is the RESOLVED side (post-flip), set by updatePosition. */
.popup-dialog.preparing-animation {
  transform: scale(var(--ty-popup-scale, 0.96));
}

/* The prep pose must land instantly. Transitioned, it had barely left
   scale(1) when .open arrived a frame later, so the entrance (and any
   springy --ty-popup-ease) ran over almost no distance. */
.popup-dialog.preparing-animation:not(.open) {
  transition: none;
}

.popup-dialog[data-side="bottom"].preparing-animation:not(.open) {
  transform: translateY(-6px) scale(var(--ty-popup-scale, 0.96));
}

.popup-dialog[data-side="top"].preparing-animation:not(.open) {
  transform: translateY(6px) scale(var(--ty-popup-scale, 0.96));
}

.popup-dialog[data-side="left"].preparing-animation:not(.open) {
  transform: translateX(6px) scale(var(--ty-popup-scale, 0.96));
}

.popup-dialog[data-side="right"].preparing-animation:not(.open) {
  transform: translateX(-6px) scale(var(--ty-popup-scale, 0.96));
}

.popup-dialog.open {
  visibility: visible;
  opacity: 1;
  transform: scale(1);
  pointer-events: auto;
  /* Visible at once, the opacity fades it in: focusable as soon as openPopup
     moves focus in. Closing still keeps it visible through the fade-out. */
  transition-duration: var(--ty-popup-duration, 180ms), 0s, var(--ty-popup-duration, 180ms);
}

/* Make dialog backdrop transparent like dropdown/date-picker */
.popup-dialog::backdrop {
  background: transparent;
}

/* Neutral structural container — users control all visuals via slotted content */
.popup-container {
  display: contents;
}

/* Slotted content defines its own styling */
#popup-content {
  display: contents;
}

/* Users have complete control over the popup's appearance; only essential
   positioning is imposed here. */
#popup-content ::slotted(*) {
  position: relative;

  /* Prevent content from being too wide - still helpful */
  max-width: min(400px, 90vw);
  max-height: min(500px, 80vh);
  overflow: auto;
}
`;
