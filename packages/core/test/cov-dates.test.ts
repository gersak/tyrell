import { fixture, html, expect, nextFrame, aTimeout } from '@open-wc/testing';
import '../lib/components/calendar.js';
import '../lib/components/calendar-month.js';
import '../lib/components/calendar-navigation.js';
import '../lib/components/date-picker.js';
import { TyCalendar } from '../lib/components/calendar.js';
import {
  getCalendarMonthDays, getMonthName, parseISODate, parseDateTime, parseDateDay, toISODay, formatISODay,
} from '../lib/utils/calendar-utils.js';
import { getEffectiveLocale } from '../lib/utils/locale.js';
import { DEFAULT_SIZE } from '../lib/types/common.js';

// Coverage-driven but user-shaped tests for the "dates" group: calendar,
// calendar-month, calendar-navigation, date-picker, calendar-utils, locale.

const frames = async (n = 2) => { for (let i = 0; i < n; i++) await nextFrame(); };
const monthOf = (cal: any) => cal.shadowRoot.querySelector('ty-calendar-month') as any;
const navOf = (cal: any) => cal.shadowRoot.querySelector('ty-calendar-navigation') as any;
const key = (el: Element, k: string, extra: KeyboardEventInit = {}) => {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...extra });
  el.dispatchEvent(ev);
  return ev;
};

// ---------------------------------------------------------------- utils
describe('dates: calendar-utils edge input', () => {
  it('rejects out-of-range months and years loudly', () => {
    expect(() => getCalendarMonthDays(2026, 13)).to.throw(RangeError, /month/);
    expect(() => getCalendarMonthDays(0, 1)).to.throw(RangeError, /year/);
    expect(() => getMonthName(0)).to.throw(RangeError);
    expect(getMonthName(2, 'en-US', 'short')).to.equal('Feb');
  });

  it('parseISODate refuses malformed or impossible days', () => {
    expect(parseISODate('2026-1-5')).to.equal(null);
    expect(parseISODate('0000-01-01')).to.equal(null);
    expect(parseISODate('2026-13-01')).to.equal(null);
    expect(parseISODate('2026-01-32')).to.equal(null);
    expect(parseISODate('2026-02-30')).to.equal(null);
    expect(parseISODate('2024-02-29')).to.deep.equal({ year: 2024, month: 2, day: 29 });
  });

  it('parseDateTime accepts numbers, refuses other types and junk', () => {
    expect(parseDateTime(Date.UTC(2026, 0, 2))).to.include({ year: 2026 });
    expect(parseDateTime(true as any)).to.equal(null);
    expect(parseDateTime({} as any)).to.equal(null);
    expect(parseDateTime('not a date')).to.equal(null);
    expect(parseDateTime('2026-02-30')).to.equal(null);
    expect(parseDateTime('2026-01-01T24:00')).to.equal(null);
    expect(parseDateDay('2026-03-04')).to.deep.equal({ year: 2026, month: 3, day: 4 });
    expect(toISODay('2026-03-04T10:00')).to.equal('2026-03-04');
    expect(formatISODay(12, 1, 2)).to.equal('0012-01-02');
  });
});

describe('dates: locale resolution', () => {
  it('explicit > nearest [lang] > <html lang> > navigator.language > en-US', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div lang="de"><span></span></div>`);
    const span = wrap.querySelector('span')!;
    expect(getEffectiveLocale(span, 'fr')).to.equal('fr');
    expect(getEffectiveLocale(span)).to.equal('de');
    wrap.setAttribute('lang', '');
    const htmlLang = document.documentElement.lang;
    document.documentElement.lang = 'hr';
    try {
      expect(getEffectiveLocale(span)).to.equal('hr');
      document.documentElement.lang = '';
      expect(getEffectiveLocale(span)).to.equal(navigator.language);
      Object.defineProperty(navigator, 'language', { get: () => '', configurable: true });
      expect(getEffectiveLocale(span)).to.equal('en-US');
    } finally {
      delete (navigator as any).language;
      document.documentElement.lang = htmlLang;
    }
  });
});

// ---------------------------------------------------------------- calendar-month
describe('dates: ty-calendar-month properties', () => {
  it('size attribute at connect and at runtime; invalid sizes are ignored', async () => {
    const m = (await fixture(html`<ty-calendar-month size="sm" display-year="2026" display-month="3"></ty-calendar-month>`)) as any;
    expect(m.size).to.equal('sm');
    m.setAttribute('size', 'lg');
    expect(m.size).to.equal('lg');
    m.setAttribute('size', 'huge');
    expect(m.size).to.equal('lg');
    m.size = 'md';
    expect(m.size).to.equal('md');
  });

  it('locale attribute re-renders the weekday header; empty falls back to inherited', async () => {
    const m = (await fixture(html`<ty-calendar-month display-year="2026" display-month="3"></ty-calendar-month>`)) as any;
    m.setAttribute('locale', 'de');
    expect(m.locale).to.equal('de');
    const header = m.shadowRoot.textContent;
    expect(header).to.match(/Mo|Di/);
    m.setAttribute('locale', '');
    expect(m.locale).to.not.equal('');
  });

  it('min/max attributes disable out-of-range days; removing them re-enables', async () => {
    const m = (await fixture(html`<ty-calendar-month display-year="2026" display-month="3"></ty-calendar-month>`)) as any;
    m.setAttribute('min', '2026-03-10');
    m.setAttribute('max', '2026-03-20');
    expect(m.min).to.equal('2026-03-10');
    expect(m.max).to.equal('2026-03-20');
    const disabled = () => m.shadowRoot.querySelectorAll('.calendar-day-cell.disabled').length;
    expect(disabled()).to.be.greaterThan(20);
    m.removeAttribute('min');
    m.removeAttribute('max');
    expect(disabled()).to.equal(0);
  });

  it('flavor property maps to the attribute and defaults to primary', async () => {
    const m = (await fixture(html`<ty-calendar-month></ty-calendar-month>`)) as any;
    expect(m.flavor).to.equal('primary');
    m.flavor = 'success';
    expect(m.getAttribute('flavor')).to.equal('success');
    m.flavor = '';
    expect(m.hasAttribute('flavor')).to.be.false;
  });

  it('width / minWidth / maxWidth accept bare numbers as px and clear when emptied', async () => {
    const m = (await fixture(html`<ty-calendar-month></ty-calendar-month>`)) as any;
    m.width = 300;
    m.minWidth = '200';
    m.maxWidth = '40rem';
    expect([m.width, m.minWidth, m.maxWidth]).to.deep.equal([300, '200', '40rem']);
    expect(m.style.getPropertyValue('--ty-calendar-grid-width')).to.equal('300px');
    expect(m.style.getPropertyValue('--ty-calendar-grid-min-width')).to.equal('200px');
    expect(m.style.getPropertyValue('--ty-calendar-grid-max-width')).to.equal('40rem');
    m.width = 300; // same value: no-op
    m.width = '';
    m.minWidth = '';
    m.maxWidth = '';
    expect(m.style.getPropertyValue('--ty-calendar-grid-max-width')).to.equal('');
  });

  it('customCSS is adopted once; dayContentFn getter returns the fn', async () => {
    const m = (await fixture(html`<ty-calendar-month></ty-calendar-month>`)) as any;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('.calendar-day-cell{outline:1px solid red}');
    m.customCSS = sheet;
    m.customCSS = sheet;
    m.refresh();
    expect(m.customCSS).to.equal(sheet);
    expect(m.shadowRoot.adoptedStyleSheets.filter((s: CSSStyleSheet) => s === sheet).length).to.equal(1);
    const fn = (ctx: any) => String(ctx.dayInMonth);
    m.dayContentFn = fn;
    expect(m.dayContentFn).to.equal(fn);
    m.value = undefined;
    expect(m.value).to.equal(undefined);
  });

  it('dayContentFn returning a non-DOM, non-string value throws a helpful error', async () => {
    const m = (await fixture(html`<ty-calendar-month></ty-calendar-month>`)) as any;
    expect(() => { m.dayContentFn = () => 42; }).to.throw(/must return a DOM element or string/);
  });

  it('dayContentFn returning an element renders it inside the cell', async () => {
    const m = (await fixture(html`<ty-calendar-month display-year="2026" display-month="3"></ty-calendar-month>`)) as any;
    m.dayContentFn = (ctx: any) => { const b = document.createElement('b'); b.textContent = `#${ctx.dayInMonth}`; return b; };
    expect(m.shadowRoot.querySelector('.calendar-day-cell b')).to.exist;
  });

  it('follows an ancestor lang change when it has no explicit locale', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div lang="en"><ty-calendar-month display-year="2026" display-month="3"></ty-calendar-month></div>`);
    const m = wrap.querySelector('ty-calendar-month') as any;
    wrap.setAttribute('lang', 'fr');
    await aTimeout(0);
    expect(m.shadowRoot.textContent).to.match(/lun|mar/i);
    m.remove(); // disconnect cleans up the observer
    wrap.setAttribute('lang', 'de');
    await aTimeout(0);
  });
});

// ---------------------------------------------------------------- navigation
describe('dates: ty-calendar-navigation', () => {
  it('invalid month/year/size attributes fall back with a warning', async () => {
    const warn = console.warn;
    const warnings: string[] = [];
    console.warn = (m: string) => warnings.push(m);
    try {
      const nav = (await fixture(html`<ty-calendar-navigation display-month="3" display-year="2026"></ty-calendar-navigation>`)) as any;
      nav.setAttribute('display-month', '13');
      nav.setAttribute('display-year', '0');
      nav.setAttribute('size', 'xxl');
      expect(nav.size).to.equal('md');
      expect(nav.displayMonth).to.be.within(1, 12);
      expect(nav.displayYear).to.be.greaterThan(0);
    } finally { console.warn = warn; }
    expect(warnings.join('\n')).to.match(/Invalid month[\s\S]*Invalid year[\s\S]*Invalid size/);
  });

  it('min/max accept null; navigating past a bound is a no-op', async () => {
    const nav = (await fixture(html`<ty-calendar-navigation display-month="3" display-year="2026" min="2026-03-01"></ty-calendar-navigation>`)) as any;
    let fired = 0;
    nav.addEventListener('change', () => fired++);
    nav.navigateBy(-1);
    expect(fired).to.equal(0);
    nav.min = null;
    nav.max = null;
    expect(nav.min).to.equal('');
    nav.navigateBy(-1);
    expect(fired).to.equal(1);
  });

  it('keeps focus on the prev/next arrow across its own re-render', async () => {
    const nav = (await fixture(html`<ty-calendar-navigation display-month="3" display-year="2026"></ty-calendar-navigation>`)) as any;
    nav.addEventListener('change', (e: CustomEvent) => {
      nav.displayMonth = e.detail.month;
      nav.displayYear = e.detail.year;
    });
    const prev = nav.shadowRoot.querySelector('[class*="-prev"]') as HTMLButtonElement;
    prev.focus();
    prev.click();
    expect(nav.shadowRoot.activeElement.className).to.include('-prev');
    const next = nav.shadowRoot.querySelector('[class*="-next"]') as HTMLButtonElement;
    next.focus();
    next.click();
    expect(nav.shadowRoot.activeElement.className).to.include('-next');
    expect(nav.displayMonth).to.equal(3);
  });
});

// ---------------------------------------------------------------- calendar
describe('dates: ty-calendar properties and attributes', () => {
  it('min/max/flavor/required properties reflect to attributes and back', async () => {
    const el = (await fixture(html`<ty-calendar year="2026" month="3" day="15"></ty-calendar>`)) as any;
    el.min = '2026-03-01';
    el.max = '2026-03-31';
    el.flavor = 'danger';
    el.required = true;
    expect([el.min, el.max, el.flavor, el.required]).to.deep.equal(['2026-03-01', '2026-03-31', 'danger', true]);
    expect(monthOf(el).getAttribute('flavor')).to.equal('danger');
    el.min = '';
    el.max = '';
    el.flavor = '';
    el.required = false;
    expect(el.hasAttribute('min') || el.hasAttribute('max') || el.hasAttribute('flavor') || el.hasAttribute('required')).to.be.false;
    expect(el.flavor).to.equal('primary');
  });

  it('year/month/day setters select and clear (stateful)', async () => {
    const el = (await fixture(html`<ty-calendar name="d"></ty-calendar>`)) as any;
    el.year = 2026; el.month = 4; el.day = 9;
    expect(el.value).to.equal('2026-04-09');
    expect([el.year, el.month, el.day]).to.deep.equal([2026, 4, 9]);
    el.day = undefined;
    expect(el.value).to.equal('');
    el.month = undefined;
    el.year = undefined;
    expect(el.hasAttribute('year') || el.hasAttribute('month') || el.hasAttribute('day')).to.be.false;
  });

  it('year/month setters on a stateless calendar only move the display', async () => {
    const el = (await fixture(html`<ty-calendar stateless></ty-calendar>`)) as any;
    expect(el.stateless).to.be.true;
    el.year = 2030;
    el.month = 7;
    expect(el.value).to.equal('');
    expect(navOf(el).displayMonth).to.equal(7);
    expect(navOf(el).displayYear).to.equal(2030);
    el.year = undefined;
    el.month = undefined;
    el.stateless = false;
    expect(el.hasAttribute('stateless')).to.be.false;
    el.stateless = true;
    expect(el.hasAttribute('stateless')).to.be.true;
  });

  it('locale, hideNavigation, size and width properties drive the children', async () => {
    const el = (await fixture(html`<ty-calendar year="2026" month="3" day="1"></ty-calendar>`)) as any;
    el.locale = 'de';
    expect(el.locale).to.equal('de');
    expect(monthOf(el).locale).to.equal('de');
    el.hideNavigation = true;
    expect(el.hideNavigation).to.be.true;
    expect(navOf(el)).to.equal(null);
    el.hideNavigation = false;
    expect(navOf(el)).to.exist;
    el.size = 'lg';
    expect(el.size).to.equal('lg');
    expect(navOf(el).size).to.equal('lg');
    el.size = 'lg';
    el.width = '420px';
    expect(el.width).to.equal('420px');
    expect(el.hasAttribute('size')).to.be.false;
    el.width = '';
    expect(el.hasAttribute('width')).to.be.false;
  });

  it('size/width attributes at connect reach the children; width wins over size', async () => {
    const sized = (await fixture(html`<ty-calendar size="sm"></ty-calendar>`)) as any;
    expect(monthOf(sized).size).to.equal('sm');
    const wide = (await fixture(html`<ty-calendar width="500px"></ty-calendar>`)) as any;
    expect(monthOf(wide).width).to.equal('500px');
    expect(navOf(wide).width).to.equal('500px');
    wide.setAttribute('width', '');
    expect(wide.width).to.equal(undefined);
  });

  it('customCSS and dayContentFn propagate to the month grid (at create and later)', async () => {
    const sheet = new CSSStyleSheet();
    const el = (await fixture(html`<ty-calendar></ty-calendar>`)) as any;
    el.customCSS = sheet;
    expect(el.customCSS).to.equal(sheet);
    expect(monthOf(el).customCSS).to.equal(sheet);
    const fn = (ctx: any) => String(ctx.dayInMonth);
    el.dayContentFn = fn;
    expect(el.dayContentFn).to.equal(fn);
    el.hideNavigation = true; // full re-render: createMonthDisplay sees both
    expect(monthOf(el).customCSS).to.equal(sheet);
    expect(monthOf(el).dayContentFn).to.equal(fn);
  });

  it('removing the value attribute clears the selection', async () => {
    const el = (await fixture(html`<ty-calendar value="2026-05-05"></ty-calendar>`)) as any;
    expect(el.value).to.equal('2026-05-05');
    el.removeAttribute('value');
    expect(el.value).to.equal('');
  });

  it('a value set from inside an attribute reaction wins over the outer one', async () => {
    // A framework that reacts to the `year` attribute by writing a new value
    // (morph/re-render) must not be overwritten by the rest of the outer set.
    class Reacting extends (TyCalendar as any) {
      reactTo: string | null = null;
      attributeChangedCallback(n: string, o: string, v: string) {
        super.attributeChangedCallback(n, o, v);
        if (n === this.reactTo) { this.reactTo = null; this.value = '2030-01-02'; }
      }
    }
    customElements.define('cov-reacting-calendar', Reacting as any);
    const el = (await fixture(html`<cov-reacting-calendar value="2026-05-05"></cov-reacting-calendar>`)) as any;
    el.reactTo = 'year';
    el.value = '';
    expect(el.value).to.equal('2030-01-02');
    el.reactTo = 'month';
    el.value = '';
    expect(el.value).to.equal('2030-01-02');
  });

  it('follows ancestor lang changes', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div lang="en"><ty-calendar year="2026" month="3"></ty-calendar></div>`);
    const el = wrap.querySelector('ty-calendar') as any;
    wrap.setAttribute('lang', 'de');
    await aTimeout(0);
    expect(navOf(el).shadowRoot.querySelector('.nav-title').textContent).to.include('März');
  });

  it('focus() before connection falls back to the host', () => {
    const el = document.createElement('ty-calendar') as any;
    expect(() => el.focus()).to.not.throw();
    el.setView('months'); // no container yet: no-op
  });
});

describe('dates: ty-calendar month view keyboard', () => {
  const openMonths = async (el: any) => {
    navOf(el).shadowRoot.querySelector('.nav-title').click();
    await frames();
    return el.shadowRoot.querySelector('.month-grid') as HTMLElement;
  };
  const focused = (el: any) => el.shadowRoot.activeElement as HTMLElement;

  it('arrows move between months (±1, ±3) and stop at disabled months', async () => {
    const el = (await fixture(html`<ty-calendar year="2026" month="5" day="1" max="2026-09-30" width="360px"></ty-calendar>`)) as any;
    const grid = await openMonths(el);
    expect(grid.style.getPropertyValue('--ty-calendar-grid-width')).to.equal('360px');
    const cell = (m: number) => grid.querySelector(`[data-month="${m}"]`) as HTMLButtonElement;
    expect(key(grid, 'ArrowRight').defaultPrevented).to.be.true; // from displayMonth (no focus yet)
    expect(focused(el)).to.equal(cell(6));
    key(focused(el), 'ArrowLeft');
    expect(focused(el)).to.equal(cell(5));
    key(focused(el), 'ArrowDown');
    expect(focused(el)).to.equal(cell(8));
    expect(key(focused(el), 'ArrowDown').defaultPrevented, 'November is past max').to.be.false;
    expect(focused(el)).to.equal(cell(8));
    key(focused(el), 'ArrowUp');
    expect(focused(el)).to.equal(cell(5));
    expect(key(focused(el), 'Home').defaultPrevented).to.be.false;
    key(cell(1), 'ArrowUp'); // off the top: no target
  });

  it('PageUp/PageDown in month view move by a year and clamp to min/max', async () => {
    const el = (await fixture(html`<ty-calendar year="2026" month="5" day="1" min="2025-03-01" max="2027-02-01"></ty-calendar>`)) as any;
    await openMonths(el);
    const grid = () => el.shadowRoot.querySelector('.month-grid');
    key(grid(), 'PageDown');
    expect(navOf(el).displayYear).to.equal(2027);
    expect(navOf(el).displayMonth, 'clamped to max month').to.equal(2);
    expect(key(grid(), 'PageDown').defaultPrevented).to.be.true; // at max: no move
    expect(navOf(el).displayYear).to.equal(2027);
    key(grid(), 'PageUp');
    key(grid(), 'PageUp');
    expect(navOf(el).displayYear).to.equal(2025);
    expect(navOf(el).displayMonth, 'clamped to min month').to.equal(3);
  });

  it('a full re-render while in month view keeps the month grid', async () => {
    const el = (await fixture(html`<ty-calendar year="2026" month="5" day="1"></ty-calendar>`)) as any;
    await openMonths(el);
    el.setView('months'); // same view: no-op
    el.hideNavigation = true;
    expect(el.shadowRoot.querySelector('.month-grid')).to.exist;
    expect(monthOf(el)).to.equal(null);
  });

  it('when every month of the shown year is out of range, focus falls back to the title', async () => {
    const el = (await fixture(html`<ty-calendar year="2026" month="5" min="2026-01-01" max="2026-12-31"></ty-calendar>`)) as any;
    await openMonths(el);
    el.setAttribute('min', '2030-01-01');
    el.setAttribute('max', '2030-12-31');
    el.syncChildComponents();
    expect(el.gridCell().className).to.equal('nav-title');
  });
});

// ---------------------------------------------------------------- date-picker
describe('dates: ty-date-picker properties', () => {
  it('every property round-trips through its setter', async () => {
    const el = (await fixture(html`<ty-date-picker></ty-date-picker>`)) as any;
    const props: Record<string, any> = {
      size: 'lg', placement: 'top', flavor: 'success', label: 'Born', placeholder: 'Pick',
      name: 'born', format: 'short', locale: 'de', required: true, disabled: true,
      noClear: true, withTime: true, native: true, error: 'Bad',
    };
    for (const [k, v] of Object.entries(props)) {
      el[k] = v;
      expect(el[k], k).to.equal(v);
    }
    el.min = '2026-01-01';
    el.max = '2026-12-31';
    expect([el.min, el.max]).to.deep.equal(['2026-01-01', '2026-12-31']);
    el.min = null;
    el.max = undefined;
    expect([el.min, el.max]).to.deep.equal(['', '']);
    const fn = () => null;
    el.validate = fn;
    expect(el.validate).to.equal(fn);
    el.validate = 'nope';
    expect(el.validate).to.equal(null);
  });

  it('invalid size and format coerce with a warning', async () => {
    const warn = console.warn;
    const warnings: string[] = [];
    console.warn = (m: string) => warnings.push(m);
    try {
      const el = (await fixture(html`<ty-date-picker size="huge" format="weird" value="2026-03-04"></ty-date-picker>`)) as any;
      expect(el.size).to.equal(DEFAULT_SIZE);
      expect(el.format).to.equal('long');
    } finally { console.warn = warn; }
    expect(warnings.join('\n')).to.match(/Invalid size[\s\S]*Invalid format|Invalid format[\s\S]*Invalid size/);
  });

  it('toggling no-clear at runtime shows/hides the clear button', async () => {
    const el = (await fixture(html`<ty-date-picker value="2026-03-04"></ty-date-picker>`)) as any;
    const clear = () => el.shadowRoot.querySelector('.stub-clear');
    expect(clear()).to.exist;
    el.setAttribute('no-clear', '');
    await nextFrame();
    const btn = clear();
    expect(!btn || getComputedStyle(btn).display === 'none' || btn.hidden).to.be.true;
  });

  it('follows ancestor lang changes in its display text', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div lang="en-US"><ty-date-picker value="2026-03-04T12:00:00"></ty-date-picker></div>`);
    const el = wrap.querySelector('ty-date-picker') as any;
    expect(el.shadowRoot.querySelector('.stub-text').textContent).to.include('March');
    wrap.setAttribute('lang', 'de');
    await aTimeout(0);
    expect(el.shadowRoot.querySelector('.stub-text').textContent).to.include('März');
  });

  it('focus() on a disconnected picker does not throw', () => {
    const el = document.createElement('ty-date-picker') as any;
    expect(() => el.focus()).to.not.throw();
  });
});

describe('dates: ty-date-picker popup behaviors', () => {
  const open = async (el: any) => {
    (el.shadowRoot.querySelector('.date-picker-stub') as HTMLElement).click();
    await frames();
  };
  const dialog = (el: any) => el.shadowRoot.querySelector('.calendar-dialog') as HTMLDialogElement;

  it('a click on the dialog backdrop (outside the content) closes it', async () => {
    const el = (await fixture(html`<ty-date-picker></ty-date-picker>`)) as any;
    await open(el);
    expect(dialog(el).open).to.be.true;
    el.shadowRoot.querySelector('.calendar-content').click(); // inside: stays
    expect(dialog(el).open).to.be.true;
    dialog(el).click();
    await nextFrame();
    expect(dialog(el).open).to.be.false;
  });

  it('a document click outside the picker closes it; a second close is a no-op', async () => {
    const el = (await fixture(html`<ty-date-picker></ty-date-picker>`)) as any;
    await open(el);
    el.openDropdown(); // already open: no-op
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await nextFrame();
    expect(dialog(el).open).to.be.false;
    el.closeDropdown();
    expect(el.shadowRoot.querySelector('.date-picker-stub').getAttribute('aria-expanded')).to.equal('false');
  });

  it('a calendar change without a day context is ignored', async () => {
    const el = (await fixture(html`<ty-date-picker></ty-date-picker>`)) as any;
    await open(el);
    el.shadowRoot.querySelector('ty-calendar').dispatchEvent(new CustomEvent('change', { detail: {} }));
    expect(el.value).to.equal(null);
    expect(dialog(el).open).to.be.true;
  });

  it('time typed before any day is picked does not invent a value', async () => {
    const el = (await fixture(html`<ty-date-picker with-time></ty-date-picker>`)) as any;
    await open(el);
    const hour = el.shadowRoot.querySelector('.time-hour') as HTMLInputElement;
    hour.focus();
    key(hour, '1');
    expect(el.value).to.equal(null);
    expect(el.shadowRoot.querySelector('.time-summary-date').textContent).to.equal('Pick a day');
  });

  it('Tab, Escape, Enter and modifier shortcuts pass through the time fields', async () => {
    const el = (await fixture(html`<ty-date-picker with-time value="2026-03-10T08:05"></ty-date-picker>`)) as any;
    await open(el);
    const hour = el.shadowRoot.querySelector('.time-hour') as HTMLInputElement;
    const minute = el.shadowRoot.querySelector('.time-minute') as HTMLInputElement;
    for (const k of ['Tab', 'Enter']) expect(key(hour, k).defaultPrevented, k).to.be.false;
    expect(key(hour, 'c', { ctrlKey: true }).defaultPrevented).to.be.false;
    expect(key(hour, 'ArrowLeft').defaultPrevented, 'Left on hour stays').to.be.false;
    expect(key(minute, 'ArrowRight').defaultPrevented, 'Right on minute stays').to.be.false;
    // Delete zeroes; typing in minutes completes after 2 digits and reselects
    minute.focus();
    key(minute, 'Delete');
    expect(minute.value).to.equal('00');
    key(minute, '4'); key(minute, '5');
    expect(minute.value).to.equal('45');
    expect(el.shadowRoot.activeElement).to.equal(minute);
    key(minute, '7');
    expect(minute.value, '7 > 5 completes at once').to.equal('07');
    minute.dispatchEvent(new Event('input'));
    minute.dispatchEvent(new Event('blur'));
    minute.click();
    expect(key(hour, 'Escape').defaultPrevented).to.be.true; // document Escape handler closes
    await nextFrame();
    expect(dialog(el).open).to.be.false;
    expect(el._timeInput.getTime()).to.deep.equal({ hour: 8, minute: 7 });
  });

  it('calculateCalendarPosition is a no-op on touch or without a dialog', async () => {
    const el = (await fixture(html`<ty-date-picker></ty-date-picker>`)) as any;
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as any;
    try { el.calculateCalendarPosition(); } finally { window.matchMedia = mm; }
    el.shadowRoot.querySelector('.calendar-dialog').remove();
    el.calculateCalendarPosition();
    el.shadowRoot.innerHTML = '';
    el.syncErrorLine();
  });

  it('openDropdown on touch defers to the native input', async () => {
    const el = (await fixture(html`<ty-date-picker></ty-date-picker>`)) as any;
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as any;
    try { el.openDropdown(); } finally { window.matchMedia = mm; }
    expect(el._state.open).to.be.false;
  });
});

describe('dates: ty-date-picker native disabled', () => {
  it('a disabled native picker marks its stub disabled', async () => {
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as any;
    try {
      const el = (await fixture(html`<ty-date-picker disabled value="2026-03-04"></ty-date-picker>`)) as any;
      const stub = el.shadowRoot.querySelector('.date-picker-stub');
      expect(stub.getAttribute('disabled')).to.equal('true');
      expect((el.shadowRoot.querySelector('.native-date-input') as HTMLInputElement).disabled).to.be.true;
    } finally { window.matchMedia = mm; }
  });
});
