/**
 * Modal Component - wrapper around the native <dialog> element providing
 * backdrop, scroll locking and keyboard interaction, without styling content.
 * Closing runs through a cancellable `beforeclose` event (unsaved-state flows).
 */

import { lockScroll, unlockScroll } from '../utils/scroll-lock.js';
import { coerceBoolean } from '../utils/property-manager.js';
import { ensureStyles } from '../utils/styles.js';
import { upgradeProperties } from '../utils/upgrade-properties.js';
import { modalStyles } from '../styles/modal.js';
import { text, textProperties } from '../utils/text.js';

/** Built-in text; each key is an attribute that replaces it. */
const TEXTS = { 'close-label': 'Close modal' };

// Types

/**
 * Modal attributes configuration
 */
export interface ModalAttributes {
  open: boolean;                    // Controls modal visibility
  backdrop: boolean;                // Show backdrop behind modal
  closeOnOutsideClick: boolean;     // Close on backdrop click
  closeOnEscape: boolean;           // Close on ESC key
}

/**
 * How a modal close was triggered.
 */
export type ModalCloseReason =
  | 'programmatic'   // .hide() called
  | 'backdrop'       // user clicked the backdrop
  | 'escape'         // user pressed ESC
  | 'close-button'   // user clicked the built-in X
  | 'native';        // <dialog>.close() fired without us routing it

/**
 * Modal close event detail
 */
export interface ModalCloseDetail {
  reason: ModalCloseReason;
  returnValue?: string;               // Optional return value from dialog
}

/**
 * Modal beforeclose event detail — fired *before* the modal closes. The event
 * is cancellable; consumers can call `event.preventDefault()` to abort the
 * close, render their own UI (e.g. a styled "Discard changes?" prompt), and
 * later call `.hide()` themselves when ready.
 */
export interface ModalBeforeCloseDetail {
  reason: ModalCloseReason;
}

// WeakMaps for State Management

const backdropClickHandlers = new WeakMap<TyModal, (e: Event) => void>();
const escapeKeyHandlers = new WeakMap<TyModal, (e: KeyboardEvent) => void>();
const closeButtonHandlers = new WeakMap<TyModal, (e: Event) => void>();
const hoverEnterHandlers = new WeakMap<TyModal, (e: Event) => void>();
const hoverLeaveHandlers = new WeakMap<TyModal, (e: Event) => void>();
const modalIds = new WeakMap<TyModal, string>(); // Store unique modal ID for scroll locking
// Why the modal is closing, handed from closeModal() to the render() pass that
// the `open` attribute removal triggers — otherwise `close` can only ever
// report 'programmatic' and the reason the consumer saw in `beforeclose`
// (backdrop / escape / close-button) is lost.
const pendingCloseReasons = new WeakMap<TyModal, ModalCloseReason>();
// Open modals whose dialog cleanup() closed on removal: shown again on
// re-insertion without a second `open` event (see cleanup()).
const detachedOpen = new WeakSet<TyModal>();
// Open modals, in the order they were shown: the last one is on top.
const openStack: TyModal[] = [];

function dropFromStack(el: TyModal): void {
  const i = openStack.indexOf(el);
  if (i >= 0) openStack.splice(i, 1);
}

// Constants

/** Lucide X icon for the close button. */
const CLOSE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x-icon lucide-x"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;

// Helper Functions

/**
 * Boolean attribute semantics: presence -> true, explicit 'false' -> false.
 */
function parseBoolAttr(el: Element, name: string): boolean {
  if (!el.hasAttribute(name)) {
    return false;
  }
  
  const value = el.getAttribute(name);
  
  if (value !== null && value.toLowerCase() === 'false') {
    return false;
  }
  
  return true;
}

function getModalAttributes(el: TyModal): ModalAttributes {
  return {
    open: parseBoolAttr(el, 'open'),
    // The backdrop is the default; no-backdrop names the deviation (see prevent-* below).
    backdrop: !parseBoolAttr(el, 'no-backdrop'),
    // Closing is the default, so the HTML-idiomatic switch is a presence
    // boolean naming the DEVIATION: <ty-modal prevent-outside-click>.
    //
    // parseBoolAttr (not hasAttribute) on purpose, but NOT a documented API:
    // a safety net for generated markup — a server template rendering
    // prevent-escape="{{ falsy }}", or a framework that stringifies `false`
    // instead of omitting the attribute.
    closeOnOutsideClick: !parseBoolAttr(el, 'prevent-outside-click'),
    closeOnEscape: !parseBoolAttr(el, 'prevent-escape'),
  };
}

function getModalDialog(shadowRoot: ShadowRoot): HTMLDialogElement | null {
  return shadowRoot.querySelector<HTMLDialogElement>('.ty-modal-dialog');
}

/**
 * Get or create a unique modal ID for scroll locking
 */
function getModalId(el: TyModal): string {
  let id = modalIds.get(el);
  if (!id) {
    id = `modal-${el.id || Math.random().toString(36).slice(2, 11)}`;
    modalIds.set(el, id);
  }
  return id;
}

/**
 * Check if device is mobile (for hover behavior)
 */
function isMobile(): boolean {
  return window.innerWidth < 768 || navigator.maxTouchPoints > 0;
}

function dispatchModalEvent(el: TyModal, eventType: string, detail: unknown): void {
  // Non-bubbling, like the native <dialog> events these mirror. A modal opened
  // from inside another modal is a light-DOM descendant of the outer one, so a
  // bubbling `close` would land on the outer modal's own close listener and
  // take both down. Listen on the element itself.
  const event = new CustomEvent(eventType, {
    detail,
    cancelable: true,
  });
  el.dispatchEvent(event);
}

// Dialog Structure Creation

function ensureInternalDialog(shadowRoot: ShadowRoot): HTMLDialogElement {
  let dialog = getModalDialog(shadowRoot);
  
  if (!dialog) {
    dialog = document.createElement('dialog');
    const closeButton = document.createElement('button');
    const contentDiv = document.createElement('div');
    const slot = document.createElement('slot');
    
    dialog.className = 'ty-modal-dialog';
    // Styleable from outside: ty-modal::part(dialog)
    dialog.setAttribute('part', 'dialog');
    
    closeButton.className = 'close-button';
    closeButton.type = 'button';
    closeButton.innerHTML = CLOSE_ICON;
    
    contentDiv.className = 'modal-content';
    contentDiv.appendChild(slot);
    
    dialog.appendChild(closeButton);
    dialog.appendChild(contentDiv);
    shadowRoot.appendChild(dialog);
  }
  
  return dialog;
}

// Event Handlers

/**
 * Close modal with cancellable beforeclose lifecycle.
 *
 *   1. Emit `beforeclose` (cancellable, bubbles, composed). Consumers can
 *      `event.preventDefault()` to abort the close — render your own UI for
 *      unsaved-state flows.
 *   2. Remove the `open` attribute, which triggers the actual close.
 *
 * Callers pass `reason` so consumers can decide differently based on intent
 * (e.g. "OK to discard via ESC, but not via .hide() during a save").
 */
function closeModal(
  el: TyModal,
  reason: ModalCloseReason = 'programmatic',
  opts?: { force?: boolean }
): void {
  const shadowRoot = el.shadowRoot;
  const dialog = shadowRoot ? getModalDialog(shadowRoot) : null;

  if (!dialog || !dialog.open) return;

  // `force: true` bypasses the cancellable event. Used by consumers AFTER
  // they've shown their own confirm UI and the user said "yes, close" —
  // calling `.hide()` again without force would re-trigger their intercept.
  if (!opts?.force) {
    const beforeClose = new CustomEvent<ModalBeforeCloseDetail>('beforeclose', {
      detail: { reason },
      cancelable: true,
    });
    el.dispatchEvent(beforeClose);
    if (beforeClose.defaultPrevented) return;
  }

  // Remove open attribute (triggers actual close, which emits `close`).
  pendingCloseReasons.set(el, reason);
  el.removeAttribute('open');
}

function openModal(el: TyModal): void {
  el.setAttribute('open', 'true');
}

function handleBackdropClick(el: TyModal, event: Event): void {
  event.stopPropagation();
  const shadowRoot = el.shadowRoot;
  const dialog = shadowRoot ? getModalDialog(shadowRoot) : null;
  
  // Only close if clicking on dialog backdrop (not content)
  if (dialog && event.target === dialog) {
    event.preventDefault();
    closeModal(el, 'backdrop');
  }
}

/**
 * The key comes from inside a modal dialog nested in this one that is still
 * open — a ty-select list, a date-picker calendar, a ty-popup. That one is on
 * top, so the key is its own (native nested dialogs close top-down): leave it
 * alone entirely, propagation included, since those components listen on
 * document.
 */
function fromNestedDialog(dialog: HTMLDialogElement, event: Event): boolean {
  for (const node of event.composedPath()) {
    if (node === dialog) return false;
    if (node instanceof HTMLDialogElement && node.matches(':modal')) return true;
  }
  return false;
}

/**
 * Close the modal dialogs still open inside the modal's content (a select
 * list, a calendar, a popup, a nested modal). Each sits in the top layer on
 * its own, so closing the modal would leave it open: hidden along with the
 * modal, yet still modal (the page stays inert) and still holding its scroll
 * lock. The components watch their dialog and tidy up after it. A nested
 * ty-modal closes its own way, so its `close` carries the reason and its lock
 * goes at once. Content a wrapper component slots into the modal from its own
 * light DOM counts as well.
 */
function closeNestedDialogs(root: ParentNode): void {
  walkNested(root, (node) => {
    if (node instanceof TyModal && node.open) node.removeAttribute('open');
    if (node instanceof HTMLDialogElement && node.matches(':modal')) node.close();
    return false;
  });
}

/** A modal dialog is open inside the modal's content: it is on top. */
function hasOpenNestedDialog(root: ParentNode): boolean {
  return walkNested(root, (node) => node instanceof HTMLDialogElement && node.matches(':modal'));
}

/** Every element in the content, through shadow roots and slots; stops when `visit` says so. */
function walkNested(root: ParentNode, visit: (node: Element) => boolean, seen = new WeakSet<Element>()): boolean {
  const walk = (node: Element): boolean => {
    if (seen.has(node)) return false;
    seen.add(node);
    if (visit(node)) return true;
    if (node.shadowRoot && walkNested(node.shadowRoot, visit, seen)) return true;
    if (node instanceof HTMLSlotElement) {
      for (const assigned of node.assignedElements({ flatten: true })) {
        if (walk(assigned) || walkNested(assigned, visit, seen)) return true;
      }
    }
    return false;
  };
  return Array.from(root.querySelectorAll('*')).some(walk);
}

function handleEscapeKey(el: TyModal, event: KeyboardEvent): void {
  const dialog = event.currentTarget as HTMLDialogElement;
  if (fromNestedDialog(dialog, event)) return;
  event.stopPropagation();
  if (event.key === 'Escape') {
    event.preventDefault();
    closeModal(el, 'escape');
  }
}

/**
 * Escape with focus outside every open dialog (on <body>: after a click on
 * the backdrop, or a blur) belongs to the top modal. The dialog's own keydown
 * handler never sees it, and the browser's close request alone isn't enough:
 * a second Escape without user activation in between can't be cancelled, so
 * prevent-escape would give way. Consume the key and decide here.
 */
function handleDocumentEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const top = openStack[openStack.length - 1];
  if (!top) return;
  if (event.composedPath().some((n) => n instanceof HTMLDialogElement && n.open)) return;
  // A select list, calendar or popup open in it is on top: the key is theirs
  if (hasOpenNestedDialog(top)) return;
  event.preventDefault();
  if (getModalAttributes(top).closeOnEscape) closeModal(top, 'escape');
}

if (typeof document !== 'undefined') document.addEventListener('keydown', handleDocumentEscape);

function handleCloseButtonClick(el: TyModal, event: Event): void {
  event.preventDefault();
  event.stopPropagation();
  closeModal(el, 'close-button');
}

function handleHoverEnter(_el: TyModal, event: Event): void {
  const content = event.currentTarget as HTMLElement;
  const dialog = content.closest('.ty-modal-dialog');
  if (dialog) {
    const closeButton = dialog.querySelector<HTMLElement>('.close-button');
    if (closeButton) {
      closeButton.classList.add('hide');
    }
  }
}

function handleHoverLeave(_el: TyModal, event: Event): void {
  const content = event.currentTarget as HTMLElement;
  const dialog = content.closest('.ty-modal-dialog');
  if (dialog) {
    const closeButton = dialog.querySelector<HTMLElement>('.close-button');
    if (closeButton) {
      closeButton.classList.remove('hide');
    }
  }
}

function setupBackdropClick(el: TyModal, dialog: HTMLDialogElement, enabled: boolean): void {
  const existingHandler = backdropClickHandlers.get(el);
  if (existingHandler) {
    dialog.removeEventListener('click', existingHandler);
    backdropClickHandlers.delete(el);
  }
  
  if (enabled) {
    const handler = (e: Event) => handleBackdropClick(el, e);
    backdropClickHandlers.set(el, handler);
    dialog.addEventListener('click', handler);
  }
}

function setupEscapeKey(el: TyModal, dialog: HTMLDialogElement, enabled: boolean): void {
  const existingHandler = escapeKeyHandlers.get(el);
  if (existingHandler) {
    dialog.removeEventListener('keydown', existingHandler);
    escapeKeyHandlers.delete(el);
  }
  
  if (enabled) {
    const handler = (e: KeyboardEvent) => handleEscapeKey(el, e);
    escapeKeyHandlers.set(el, handler);
    dialog.addEventListener('keydown', handler);
  } else {
    // ESC-close disabled: consume the keydown so the browser never sees a
    // close request. Without this, only the FIRST close request is
    // cancelable — the CloseWatcher anti-trap rule force-closes on a second
    // consecutive ESC (fires our close with reason 'native'). Consuming the
    // key is the standard guard-dialog approach; the Android back gesture is
    // a separate close-request path we deliberately leave force-closable, so
    // an ultimate escape hatch always remains.
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !fromNestedDialog(dialog, e)) e.preventDefault();
    };
    escapeKeyHandlers.set(el, handler);
    dialog.addEventListener('keydown', handler);
  }
}

function setupCloseButton(el: TyModal, dialog: HTMLDialogElement, showButton: boolean): void {
  const closeButton = dialog.querySelector<HTMLButtonElement>('.close-button');
  if (!closeButton) return;
  
  // Show or hide close button: hidden under prevent-outside-click
  if (showButton) {
    closeButton.style.display = '';
  } else {
    closeButton.style.display = 'none';
  }
  
  const existingHandler = closeButtonHandlers.get(el);
  if (existingHandler) {
    closeButton.removeEventListener('click', existingHandler);
    closeButtonHandlers.delete(el);
  }
  
  if (showButton) {
    const handler = (e: Event) => handleCloseButtonClick(el, e);
    closeButtonHandlers.set(el, handler);
    closeButton.addEventListener('click', handler);
  }
}

/**
 * Setup close button hover handlers (desktop only)
 */
function setupCloseButtonHover(el: TyModal, dialog: HTMLDialogElement): void {
  const modalContent = dialog.querySelector<HTMLElement>('.modal-content');
  if (!modalContent) return;
  
  const existingEnterHandler = hoverEnterHandlers.get(el);
  const existingLeaveHandler = hoverLeaveHandlers.get(el);
  
  if (existingEnterHandler) {
    modalContent.removeEventListener('mouseenter', existingEnterHandler);
    hoverEnterHandlers.delete(el);
  }
  
  if (existingLeaveHandler) {
    modalContent.removeEventListener('mouseleave', existingLeaveHandler);
    hoverLeaveHandlers.delete(el);
  }
  
  if (!isMobile()) {
    const enterHandler = (e: Event) => handleHoverEnter(el, e);
    const leaveHandler = (e: Event) => handleHoverLeave(el, e);
    
    hoverEnterHandlers.set(el, enterHandler);
    hoverLeaveHandlers.set(el, leaveHandler);
    
    modalContent.addEventListener('mouseenter', enterHandler);
    modalContent.addEventListener('mouseleave', leaveHandler);
  }
}

// Core Render Function

function render(el: TyModal): void {
  const shadowRoot = el.shadowRoot;
  if (!shadowRoot) return;
  
  const attributes = getModalAttributes(el);
  const dialog = ensureInternalDialog(shadowRoot);
  const modalId = getModalId(el);
  
  ensureStyles(shadowRoot, { css: modalStyles, id: 'ty-modal' });
  
  dialog.className = 'ty-modal-dialog';
  
  if (attributes.backdrop) {
    dialog.setAttribute('data-backdrop', 'true');
  } else {
    dialog.removeAttribute('data-backdrop');
  }
  dialog.toggleAttribute('data-sheet', parseBoolAttr(el, 'sheet'));

  // Accessible name: <dialog> has an implicit role="dialog" for free, but
  // nothing gives it a NAME unless the consumer's own slotted heading
  // happens to get wired up manually. Opt-in `label` attribute (same
  // pattern as ty-select/ty-date-picker's `label` prop) — unset stays
  // exactly as before (no regression, just no fix without opting in).
  const label = el.getAttribute('label');
  if (label) {
    dialog.setAttribute('aria-label', label);
  } else {
    dialog.removeAttribute('aria-label');
  }
  dialog.querySelector('.close-button')?.setAttribute('aria-label', text(el, TEXTS, 'close-label'));
  
  setupBackdropClick(el, dialog, attributes.closeOnOutsideClick);
  setupEscapeKey(el, dialog, attributes.closeOnEscape);

  // showModal() gives ESC-to-close for free — the browser fires `cancel` and
  // closes the dialog itself, bypassing our keydown handler entirely. That
  // made prevent-escape a no-op. Always intercept `cancel` and route
  // it through closeModal() so the attribute (and `beforeclose`) is honoured.
  dialog.oncancel = (event: Event) => {
    event.preventDefault();
    if (getModalAttributes(el).closeOnEscape) closeModal(el, 'escape');
  };
  setupCloseButton(el, dialog, attributes.closeOnOutsideClick);
  setupCloseButtonHover(el, dialog);
  
  if (attributes.open) {
    if (!dialog.open) {
      lockScroll(modalId);
      // Always modal: no-backdrop only makes ::backdrop transparent
      dialog.showModal();
      dropFromStack(el);
      openStack.push(el);
      syncBackdropZoom();
      if (!detachedOpen.delete(el)) dispatchModalEvent(el, 'open', {});
    }
  } else {
    detachedOpen.delete(el);
    dropFromStack(el);
    if (dialog.open) {
      unlockScroll(modalId);

      closeNestedDialogs(el);
      dialog.close();
      syncBackdropZoom();

      const reason = pendingCloseReasons.get(el) ?? 'programmatic';
      pendingCloseReasons.delete(el);

      dispatchModalEvent(el, 'close', { reason } as ModalCloseDetail);
    }
  }
  // no-zoom can flip while the modal is open
  syncBackdropZoom();
  
  // Handle dialog's native close event.
  //
  // Only the dialog's own: a bubbling `close` from a component inside it
  // (ty-select's and ty-date-picker's don't bubble, a third-party one's may)
  // would reach `onclose` too and close the whole modal with its dropdown.
  // The native dialog `close` event is not composed and targets the dialog
  // itself, so we only react when `event.target` is the dialog.
  dialog.onclose = (event: Event) => {
    // Stale: the close of a removal (cleanup()), arriving while the modal is
    // still out of the document or already shown again
    if (event.target !== dialog || dialog.open || !el.isConnected) return;

    unlockScroll(modalId);
    dropFromStack(el);
    closeNestedDialogs(el);

    if (el.hasAttribute('open')) {
      el.removeAttribute('open');
      dispatchModalEvent(el, 'close', {
        reason: 'native',
        returnValue: dialog.returnValue || undefined
      } as ModalCloseDetail);
    }
    syncBackdropZoom();
  };
}

/**
 * Vaul-style page zoom, on by default: while an open modal with a backdrop
 * lacks `no-zoom`, <html> carries .ty-modal-zoom and tyrell.css scales <body>
 * down slightly. The dialog lives in the top layer, which escapes ancestor
 * transforms, so only the page behind it moves. A no-backdrop modal never
 * zooms: there is no dim to go with it. State is derived, not counted — the
 * last zooming modal out clears the class, nested modals keep it.
 */
function syncBackdropZoom(): void {
  const zoom = Array.from(document.querySelectorAll('ty-modal[open], ty-dialog[open]'))
    .some((m) => parseBoolAttr(m, 'open') && !parseBoolAttr(m, 'no-backdrop') && !parseBoolAttr(m, 'no-zoom'));
  document.documentElement.classList.toggle('ty-modal-zoom', zoom);
}

function cleanup(el: TyModal): void {
  const modalId = modalIds.get(el);
  const shadowRoot = el.shadowRoot;
  const dialog = shadowRoot ? getModalDialog(shadowRoot) : null;
  
  dropFromStack(el);
  // Force unlock scroll if modal removed while open
  if (modalId) {
    unlockScroll(modalId);
    modalIds.delete(el);
  }
  syncBackdropZoom();
  
  if (!dialog) return;

  // Removed while open: out of the document the dialog leaves the top layer
  // but stays open, so a re-insertion (a framework moving the modal) found
  // it open, skipped showModal() and left a non-modal dialog with no lock.
  // Close it; `open` stays set, and render() shows it again on insertion.
  if (dialog.open) {
    dialog.close();
    detachedOpen.add(el);
  }
  
  const backdropHandler = backdropClickHandlers.get(el);
  if (backdropHandler) {
    dialog.removeEventListener('click', backdropHandler);
    backdropClickHandlers.delete(el);
  }
  
  const escapeHandler = escapeKeyHandlers.get(el);
  if (escapeHandler) {
    dialog.removeEventListener('keydown', escapeHandler);
    escapeKeyHandlers.delete(el);
  }
  
  const closeButton = dialog.querySelector<HTMLButtonElement>('.close-button');
  if (closeButton) {
    const closeHandler = closeButtonHandlers.get(el);
    if (closeHandler) {
      closeButton.removeEventListener('click', closeHandler);
      closeButtonHandlers.delete(el);
    }
  }
  
  const modalContent = dialog.querySelector<HTMLElement>('.modal-content');
  if (modalContent) {
    const enterHandler = hoverEnterHandlers.get(el);
    const leaveHandler = hoverLeaveHandlers.get(el);
    
    if (enterHandler) {
      modalContent.removeEventListener('mouseenter', enterHandler);
      hoverEnterHandlers.delete(el);
    }
    
    if (leaveHandler) {
      modalContent.removeEventListener('mouseleave', leaveHandler);
      hoverLeaveHandlers.delete(el);
    }
  }
}

// Component Definition

/**
 * TyModal Web Component
 */
export class TyModal extends HTMLElement {
  /** Programmatic API methods */
  show?: () => void;
  /**
   * Close the modal. Without `force`, fires `beforeclose` first — consumers
   * can `preventDefault()` to abort. With `force: true`, bypasses the
   * cancellable event; used when the consumer has already obtained user
   * consent through their own UI.
   */
  hide?: (opts?: { force?: boolean }) => void;
  
  static get observedAttributes() {
    return ['open', 'no-backdrop', 'no-zoom', 'sheet', 'prevent-outside-click', 'prevent-escape', 'label', ...Object.keys(TEXTS)];
  }

  // Property mirrors for the boolean attributes. Frameworks that
  // property-bind (React, Vue, CLJS wrappers) hand us real booleans —
  // `preventEscape = true` — which never reach attributeChangedCallback.
  // Reflect them to the attribute so one code path (getModalAttributes) rules.
  get open(): boolean { return parseBoolAttr(this, 'open'); }
  set open(v: boolean) { coerceBoolean(v) ? this.setAttribute('open', 'true') : this.removeAttribute('open'); }

  get noBackdrop(): boolean { return parseBoolAttr(this, 'no-backdrop'); }
  set noBackdrop(v: boolean) {
    coerceBoolean(v) ? this.setAttribute('no-backdrop', '') : this.removeAttribute('no-backdrop');
  }

  /** Full screen on phones (below 768px), sliding up from the bottom. */
  get sheet(): boolean { return parseBoolAttr(this, 'sheet'); }
  set sheet(v: boolean) {
    coerceBoolean(v) ? this.setAttribute('sheet', '') : this.removeAttribute('sheet');
  }

  get noZoom(): boolean { return parseBoolAttr(this, 'no-zoom'); }
  set noZoom(v: boolean) {
    coerceBoolean(v) ? this.setAttribute('no-zoom', '') : this.removeAttribute('no-zoom');
  }

  // Presence-boolean mirrors: true sets the attribute, false removes it —
  // like native `disabled`.
  get preventOutsideClick(): boolean { return parseBoolAttr(this, 'prevent-outside-click'); }
  set preventOutsideClick(v: boolean) {
    coerceBoolean(v) ? this.setAttribute('prevent-outside-click', '') : this.removeAttribute('prevent-outside-click');
  }

  get preventEscape(): boolean { return parseBoolAttr(this, 'prevent-escape'); }
  set preventEscape(v: boolean) {
    coerceBoolean(v) ? this.setAttribute('prevent-escape', '') : this.removeAttribute('prevent-escape');
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }
  
  connectedCallback() {
    upgradeProperties(this);
    render(this);
    
    this.show = () => openModal(this);
    this.hide = (opts?: { force?: boolean }) => closeModal(this, 'programmatic', opts);
  }
  
  disconnectedCallback() {
    cleanup(this);
  }
  
  declare closeLabel: string;

  attributeChangedCallback(_name: string, _oldValue: string | null, _newValue: string | null) {
    // React (and any framework that conditionally mounts an already-open
    // modal) sets initial attributes BEFORE inserting the element into the
    // document, and showModal() on a disconnected <dialog> throws
    // InvalidStateError. Defer — connectedCallback render()s on insertion
    // and applies `open` then.
    if (!this.isConnected) return;
    render(this);
  }
}

textProperties(TyModal, TEXTS);

if (!customElements.get('ty-modal')) {
  customElements.define('ty-modal', TyModal);
}

// Also exposed as ty-dialog — the platform/ARIA name (wraps native <dialog>).
// A constructor can only register once, hence the subclass.
if (!customElements.get('ty-dialog')) {
  customElements.define('ty-dialog', class TyDialog extends TyModal { });
}