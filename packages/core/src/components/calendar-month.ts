/**
 * TyCalendarMonth Web Component — a stateless, property-driven calendar month
 * renderer (42-day grid, Monday-first) with customizable day content/styling.
 */

import { ensureStyles } from '../utils/styles.js';
import { liftProperties, upgradeProperties } from '../utils/upgrade-properties.js';
import { syncCustomFlavorSheet } from '../utils/flavor-sheet.js';
import { calendarMonthStyles, calendarMonthCustomFlavorCss } from '../styles/calendar-month.js';
import {
  getCalendarMonthDays,
  getLocalizedWeekdays,
  localMidnight,
  parseDateDay,
  utcMidnight,
  type DayContext
} from '../utils/calendar-utils.js';
import { getEffectiveLocale, observeLocaleChanges } from '../utils/locale.js';

/**
 * Calendar size variants
 */
export type CalendarSize = 'sm' | 'md' | 'lg';

/**
 * Custom day content render function
 * Must return a DOM element or string
 */
export type DayContentFn = (dayContext: DayContext) => HTMLElement | string;

/**
 * Day click event detail
 */
export interface DayClickDetail {
  dayContext: DayContext;
  value: number;
  year: number;
  month: number;
  day: number;
  isHoliday?: boolean;
  isToday?: boolean;
  isWeekend: boolean;
  isOtherMonth: boolean;
}

function defaultDayContent(dayContext: DayContext): string {
  return dayContext.dayInMonth.toString();
}

function getDefaultDayClasses(dayContext: DayContext): string[] {
  const classes = ['calendar-day'];

  if (dayContext.today) classes.push('today');
  if (dayContext.weekend) classes.push('weekend');
  if (dayContext.otherMonth) classes.push('other-month');
  if (dayContext.isSelected) classes.push('selected');

  return classes;
}

function isDOMElement(value: unknown): value is HTMLElement {
  return value instanceof HTMLElement;
}

/**
 * A min/max day ("YYYY-MM-DD", or an instant: its local day, see parseDateDay)
 * → UTC-midnight timestamp, matching DayContext.value semantics. null when
 * unset/invalid.
 */
function isoToUTCTimestamp(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const parsed = parseDateDay(iso);
  if (!parsed) return null;
  return utcMidnight(parsed.year, parsed.month, parsed.day);
}

function normalizeSizeValue(value: string | number | null | undefined): string | null {
  if (!value || value === '') return null;

  const strValue = String(value);

  if (/^\d+(\.\d+)?$/.test(strValue)) {
    return `${strValue}px`;
  }

  // Otherwise use as-is (supports %, rem, vw, etc.)
  return strValue;
}

/**
 * TyCalendarMonth Web Component
 */
export class TyCalendarMonth extends HTMLElement {
  private _displayYear: number;
  private _displayMonth: number;
  private _locale?: string; // explicit (property or attribute); else the ancestor lang
  private _size: CalendarSize = 'md';
  private _width?: string;
  private _minWidth?: string;
  private _maxWidth?: string;
  private _dayContentFn?: DayContentFn;
  private _customCSS?: CSSStyleSheet;
  private _value?: number; // Selected date as timestamp (from parent calendar)
  private _min?: string; // ISO date - days before this are disabled
  private _max?: string; // ISO date - days after this are disabled
  private _localeObserver?: () => void; // Cleanup function for locale observer
  private _customFlavorSheet: CSSStyleSheet | null = null;

  // ARIA grid roving-tabindex state — index into the flat 42-day array.
  // null means "not yet resolved"; render() picks a sensible default
  // (selected day, else today, else the 1st rendered day) and persists it
  // across re-renders so keyboard focus survives unrelated prop changes.
  // Reset to null on month/year navigation and on a new value (see the
  // property setters below) so the grid gets a fresh default instead of a
  // stale index.
  private _focusedIndex: number | null = null;
  private _cellElements: HTMLElement[] = [];

  /**
   * Observed attributes. `display-year`/`display-month` mirror the
   * displayYear/displayMonth properties (which are what ty-calendar drives).
   */
  static get observedAttributes(): string[] {
    return ['display-year', 'display-month', 'locale', 'size', 'min', 'max', 'flavor'];
  }

  constructor() {
    super();

    const today = new Date();
    this._displayYear = today.getFullYear();
    this._displayMonth = today.getMonth() + 1; // 1-based month

    this.attachShadow({ mode: 'open' });
    // display-year/display-month go through the setters (attributeChangedCallback)
    liftProperties(this);
  }

  connectedCallback() {
    if (!this._displayMonth) {
      this._displayMonth = new Date().getMonth() + 1;
    }
    if (!this._displayYear) {
      this._displayYear = new Date().getFullYear();
    }
    if (!this._locale) {
      this._locale = this.getAttribute('locale') || undefined;
    }
    const sizeAttr = this.getAttribute('size');
    if (sizeAttr && (sizeAttr === 'sm' || sizeAttr === 'md' || sizeAttr === 'lg')) {
      this._size = sizeAttr;
    }

    // After the attribute reads: a property set before upgrade wins
    upgradeProperties(this);

    // Setup locale observer to watch for ancestor lang changes. Moot with
    // an explicit locale (ty-calendar sets one), and a redraw would replace
    // the cell ty-calendar anchors its validation to behind its back.
    this._localeObserver = observeLocaleChanges(this, () => {
      if (!this._locale) this.render();
    });

    this._syncCustomFlavor();
    this.render();
  }

  disconnectedCallback() {
    if (this._localeObserver) {
      this._localeObserver();
      this._localeObserver = undefined;
    }
  }

  attributeChangedCallback(name: string, _oldValue: string | null, newValue: string | null) {
    if (name === 'display-year' || name === 'display-month') {
      const n = Number(newValue);
      const valid = Number.isInteger(n) && (name === 'display-year' ? n > 0 : n >= 1 && n <= 12);
      if (valid) {
        if (name === 'display-year') this.displayYear = n;
        else this.displayMonth = n;
      }
    } else if (name === 'locale') {
      this._locale = newValue || undefined;
      this.render();
    } else if (name === 'size') {
      if (newValue === 'sm' || newValue === 'md' || newValue === 'lg') {
        this._size = newValue;
        this.render();
      }
    } else if (name === 'min' || name === 'max') {
      this[name === 'min' ? '_min' : '_max'] = newValue ?? undefined;
      this.render();
    } else if (name === 'flavor') {
      this._syncCustomFlavor();
    }
  }

  /**
   * Custom (non-built-in) flavors — the `flavor` attribute itself drives
   * built-in flavors directly via `:host([flavor="X"])` CSS, no JS needed.
   * See utils/flavor-sheet.ts.
   */
  private _syncCustomFlavor(): void {
    this._customFlavorSheet = syncCustomFlavorSheet(
      this.shadowRoot!,
      this._customFlavorSheet,
      this.getAttribute('flavor'),
      ({ base }) => calendarMonthCustomFlavorCss(base),
    );
  }

  get displayYear(): number {
    return this._displayYear;
  }

  set displayYear(value: number) {
    if (this._displayYear !== value) {
      this._displayYear = value;
      this._focusedIndex = null;
      this.render();
    }
  }

  get displayMonth(): number {
    return this._displayMonth;
  }

  set displayMonth(value: number) {
    if (this._displayMonth !== value) {
      this._displayMonth = value;
      this._focusedIndex = null;
      this.render();
    }
  }

  get locale(): string {
    return getEffectiveLocale(this, this._locale);
  }

  set locale(value: string) {
    if (this._locale !== value) {
      this._locale = value || undefined;
      this.render();
    }
  }

  get size(): CalendarSize {
    return this._size;
  }

  set size(value: CalendarSize) {
    if (this._size !== value) {
      this._size = value;
      this.render();
    }
  }

  get flavor(): string {
    return this.getAttribute('flavor') || 'primary';
  }

  set flavor(value: string) {
    if (value) this.setAttribute('flavor', value);
    else this.removeAttribute('flavor');
  }

  get width(): string | undefined {
    return this._width;
  }

  set width(value: string | undefined) {
    if (this._width !== value) {
      this._width = value;
      this.applyWidthProperties();
    }
  }

  get minWidth(): string | undefined {
    return this._minWidth;
  }

  set minWidth(value: string | undefined) {
    if (this._minWidth !== value) {
      this._minWidth = value;
      this.applyWidthProperties();
    }
  }

  get maxWidth(): string | undefined {
    return this._maxWidth;
  }

  set maxWidth(value: string | undefined) {
    if (this._maxWidth !== value) {
      this._maxWidth = value;
      this.applyWidthProperties();
    }
  }

  get dayContentFn(): DayContentFn | undefined {
    return this._dayContentFn;
  }

  set dayContentFn(fn: DayContentFn | undefined) {
    if (this._dayContentFn !== fn) {
      this._dayContentFn = fn;
      this.render();
    }
  }

  get customCSS(): CSSStyleSheet | undefined {
    return this._customCSS;
  }

  set customCSS(sheet: CSSStyleSheet | undefined) {
    if (this._customCSS !== sheet) {
      this._customCSS = sheet;
      this.applyCustomCSS();
    }
  }

  get min(): string | undefined {
    return this._min;
  }

  set min(value: string | undefined) {
    if (this._min !== value) {
      this._min = value;
      this.render();
    }
  }

  get max(): string | undefined {
    return this._max;
  }

  set max(value: string | undefined) {
    if (this._max !== value) {
      this._max = value;
      this.render();
    }
  }

  get value(): number | undefined {
    return this._value;
  }

  set value(timestamp: number | null | undefined) {
    const newValue = timestamp ?? undefined;
    if (this._value !== newValue) {
      this._value = newValue;
      this._focusedIndex = null; // the tab stop moves to the new selection
      this.render();
    }
  }

  /**
   * Apply width-related properties as CSS custom properties
   */
  private applyWidthProperties(): void {
    const normalizedWidth = normalizeSizeValue(this._width);
    const normalizedMinWidth = normalizeSizeValue(this._minWidth);
    const normalizedMaxWidth = normalizeSizeValue(this._maxWidth);

    if (normalizedWidth) {
      this.style.setProperty('--ty-calendar-grid-width', normalizedWidth);
    } else {
      this.style.removeProperty('--ty-calendar-grid-width');
    }

    if (normalizedMinWidth) {
      this.style.setProperty('--ty-calendar-grid-min-width', normalizedMinWidth);
    } else {
      this.style.removeProperty('--ty-calendar-grid-min-width');
    }

    if (normalizedMaxWidth) {
      this.style.setProperty('--ty-calendar-grid-max-width', normalizedMaxWidth);
    } else {
      this.style.removeProperty('--ty-calendar-grid-max-width');
    }
  }

  private applyCustomCSS(): void {
    if (!this._customCSS || !this.shadowRoot) return;

    const existing = this.shadowRoot.adoptedStyleSheets;
    if (!existing.includes(this._customCSS)) {
      this.shadowRoot.adoptedStyleSheets = [...existing, this._customCSS];
    }
  }

  /**
   * Force re-render of the calendar month
   * Useful when external data changes (e.g., async event loading)
   */
  refresh(): void {
    this.render();
  }

  /**
   * A day was picked (click, Enter, Space): it becomes the grid's tab stop and
   * takes the focus, which render() keeps on it when the pick re-renders the
   * grid. Then the events go out.
   */
  private pickDay(cell: HTMLElement, dayContext: DayContext, domEvent: Event): void {
    const index = this._cellElements.indexOf(cell);
    if (index !== -1) {
      this._cellElements.forEach((c) => c.setAttribute('tabindex', c === cell ? '0' : '-1'));
      this._focusedIndex = index;
      cell.focus({ preventScroll: true });
    }
    this.dispatchDayClick(dayContext, domEvent);
  }

  private dispatchDayClick(dayContext: DayContext, _domEvent: Event): void {
    const detail: DayClickDetail = {
      dayContext,
      value: dayContext.value,
      year: dayContext.year,
      month: dayContext.month,
      day: dayContext.dayInMonth,
      isHoliday: dayContext.holiday,
      isToday: dayContext.today,
      isWeekend: dayContext.weekend,
      isOtherMonth: dayContext.otherMonth,
    };

    // Dispatch both 'day-click' and 'day-select' (alias)
    for (const eventType of ['day-click', 'day-select']) {
      const event = new CustomEvent(eventType, {
        detail,
        bubbles: true,
        cancelable: true,
      });
      this.dispatchEvent(event);
    }
  }

  /**
   * WAI-ARIA grid pattern: gridcell + roving tabindex (exactly one cell in
   * the whole grid is tabindex="0" at a time — the rest are -1, so Tab
   * enters/exits the grid in one hop and arrow keys move focus inside it).
   * Disabled days are excluded from the roving set entirely.
   */
  private renderDayCell(dayContext: DayContext, disabled: boolean, isRoving: boolean, label: Intl.DateTimeFormat): HTMLElement {
    const dayElement = document.createElement('div');

    const content = this._dayContentFn
      ? this._dayContentFn(dayContext)
      : defaultDayContent(dayContext);

    if (this._dayContentFn && content && !isDOMElement(content) && typeof content !== 'string') {
      throw new Error(
        `Custom dayContentFn must return a DOM element or string, got: ${typeof content}. ` +
        `Use document.createElement() to create DOM elements.`
      );
    }

    const classes = getDefaultDayClasses(dayContext);
    if (disabled) classes.push('disabled');
    // Built-in content only: styles like the today dot assume a bare number.
    if (!this._dayContentFn) classes.push('default-content');
    dayElement.className = classes.join(' ');

    if (typeof content === 'string') {
      dayElement.textContent = content;
    } else if (isDOMElement(content)) {
      dayElement.appendChild(content);
    }

    dayElement.setAttribute('role', 'gridcell');
    dayElement.setAttribute('aria-label', label.format(new Date(dayContext.localValue)));
    dayElement.setAttribute('aria-selected', String(!!dayContext.isSelected));
    if (dayContext.today) dayElement.setAttribute('aria-current', 'date');

    if (disabled) {
      dayElement.setAttribute('aria-disabled', 'true');
      dayElement.setAttribute('tabindex', '-1');
    } else {
      dayElement.setAttribute('tabindex', isRoving ? '0' : '-1');
      // 'click', not pointerdown: click fires for a tap but not for a finger
      // drag, so scrolling the page over an inline calendar neither picks the
      // day under the finger nor gets cancelled by the re-render a pick
      // triggers. Disabled days don't emit.
      dayElement.addEventListener('click', (event: Event) => {
        this.pickDay(dayElement, dayContext, event);
      });
      dayElement.addEventListener('keydown', (event: Event) => {
        const ke = event as KeyboardEvent;
        if (ke.key === 'Enter' || ke.key === ' ') {
          ke.preventDefault();
          this.pickDay(dayElement, dayContext, event);
        }
      });
    }

    return dayElement;
  }

  private render(): void {
    const root = this.shadowRoot;
    if (!root) return;

    ensureStyles(root, { css: calendarMonthStyles, id: 'ty-calendar-month' });

    this.applyCustomCSS();

    this.applyWidthProperties();

    let selection: { year?: number; month?: number; day?: number } | undefined;
    if (this._value !== undefined) {
      const date = new Date(this._value);
      selection = {
        year: date.getFullYear(),
        month: date.getMonth() + 1, // Convert to 1-based
        day: date.getDate()
      };
    }

    const days = getCalendarMonthDays(this._displayYear, this._displayMonth, selection);

    const locale = this.locale;
    // Locales with no abbreviated weekdays (ar, fa, ur, sw...) return full
    // names for 'short', which crowd the grid: fall back to 'narrow' there.
    const longWeekdays = getLocalizedWeekdays(locale, 'long');
    const shortWeekdays = getLocalizedWeekdays(locale, 'short');
    const unabbreviated = shortWeekdays.join() === longWeekdays.join();
    const weekdays = unabbreviated ? getLocalizedWeekdays(locale, 'narrow') : shortWeekdays;
    const dayLabel = new Intl.DateTimeFormat(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    // The cells are rebuilt: a focus in the grid moves to the new tab stop
    const hadFocus = !!root.activeElement;
    root.innerHTML = '';

    const calendarContainer = document.createElement('div');
    calendarContainer.className = `calendar-flex-container calendar-size-${this._size}`;
    calendarContainer.setAttribute('role', 'grid');
    calendarContainer.setAttribute(
      'aria-label',
      new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' })
        .format(localMidnight(this._displayYear, this._displayMonth, 1)),
    );

    const headerRow = document.createElement('div');
    headerRow.className = 'calendar-row calendar-header-row';
    headerRow.setAttribute('role', 'row');

    weekdays.forEach((weekday, i) => {
      const headerCell = document.createElement('div');
      headerCell.className = 'calendar-cell calendar-header-cell';
      headerCell.setAttribute('role', 'columnheader');
      if (unabbreviated) headerCell.setAttribute('aria-label', longWeekdays[i]);
      headerCell.textContent = weekday;
      headerRow.appendChild(headerCell);
    });

    calendarContainer.appendChild(headerRow);

    const dayWeeks: DayContext[][] = [];
    for (let i = 0; i < 42; i += 7) {
      dayWeeks.push(days.slice(i, i + 7));
    }

    // Bounds for disabling days (UTC-midnight, same space as DayContext.value)
    const minTs = isoToUTCTimestamp(this._min);
    const maxTs = isoToUTCTimestamp(this._max);

    // Roving-tabindex target: keep the persisted index if still valid and
    // not disabled, else fall back to selected day, else today, else the
    // first rendered day — always something focusable exists in the grid.
    const disabledAt = (i: number) => {
      const v = days[i].value;
      return (minTs !== null && v < minTs) || (maxTs !== null && v > maxTs);
    };
    const firstEnabled = (pred: (i: number) => boolean): number => {
      for (let i = 0; i < 42; i++) {
        if (pred(i) && !disabledAt(i)) return i;
      }
      return -1;
    };
    let defaultIndex = firstEnabled(i => !!days[i].isSelected);
    // Only "selected" and "today" are meaningful enough to persist into
    // _focusedIndex — the arbitrary catch-all below exists purely so this
    // render always has SOMETHING to draw as tabindex="0". Parent/child prop
    // sync (see calendar.ts syncChildComponents) pushes min/max and value in
    // separate steps, so a transient render can land here with no selection
    // yet; committing that arbitrary pick to _focusedIndex would make it
    // "valid and enabled" and permanently block the real selection, once it
    // arrives, from ever reclaiming the roving-focus slot.
    let provisional = false;
    if (defaultIndex === -1) defaultIndex = firstEnabled(i => !!days[i].today);
    if (defaultIndex === -1) {
      defaultIndex = firstEnabled(() => true);
      provisional = true;
    }
    if (defaultIndex === -1) defaultIndex = 0; // every day disabled — nothing focusable either way
    if (
      this._focusedIndex === null ||
      this._focusedIndex < 0 ||
      this._focusedIndex > 41 ||
      disabledAt(this._focusedIndex)
    ) {
      this._focusedIndex = provisional ? null : defaultIndex;
    }
    const effectiveFocusedIndex = this._focusedIndex ?? defaultIndex;

    this._cellElements = [];
    let flatIndex = 0;
    dayWeeks.forEach(week => {
      const dayRow = document.createElement('div');
      dayRow.className = 'calendar-row calendar-day-row';
      dayRow.setAttribute('role', 'row');

      week.forEach(dayContext => {
        const disabled =
          (minTs !== null && dayContext.value < minTs) ||
          (maxTs !== null && dayContext.value > maxTs);
        const dayCell = this.renderDayCell(dayContext, disabled, flatIndex === effectiveFocusedIndex, dayLabel);
        dayCell.className = `${dayCell.className} calendar-cell calendar-day-cell`;
        dayRow.appendChild(dayCell);
        this._cellElements[flatIndex] = dayCell;
        flatIndex++;
      });

      calendarContainer.appendChild(dayRow);
    });

    // Arrow-key roving-tabindex navigation: Left/Right move a day,
    // Up/Down move a week — pure index arithmetic works because `days` is a
    // flat, chronologically-ordered 42-cell array (Monday-first weeks), so
    // index+1 is always the next calendar day and index+7 the next week.
    // Delegated on the grid (one listener, not 42) — this component is
    // stateless about which month is shown, so moving past the rendered
    // 42-day range just clamps at the edge rather than crossing months.
    calendarContainer.addEventListener('keydown', (event: Event) => {
      const ke = event as KeyboardEvent;
      const inline = getComputedStyle(this).direction === 'rtl' ? -1 : 1;
      const delta =
        ke.key === 'ArrowLeft' ? -inline :
        ke.key === 'ArrowRight' ? inline :
        ke.key === 'ArrowUp' ? -7 :
        ke.key === 'ArrowDown' ? 7 :
        0;
      if (delta === 0) return;

      const currentIndex = this._focusedIndex ?? defaultIndex;
      const nextIndex = currentIndex + delta;
      if (nextIndex < 0 || nextIndex > 41 || disabledAt(nextIndex)) return;

      ke.preventDefault();
      this._cellElements[currentIndex]?.setAttribute('tabindex', '-1');
      this._focusedIndex = nextIndex;
      const nextCell = this._cellElements[nextIndex];
      if (nextCell) {
        nextCell.setAttribute('tabindex', '0');
        nextCell.focus();
      }
    });

    root.appendChild(calendarContainer);
    if (hadFocus) this._cellElements[effectiveFocusedIndex]?.focus({ preventScroll: true });
  }
}

if (!customElements.get('ty-calendar-month')) {
  customElements.define('ty-calendar-month', TyCalendarMonth);
}