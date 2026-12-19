/**
 * Built-in text attributes: every string a component shows or announces on
 * its own (button names, status lines, screen-reader text) is replaceable by
 * an attribute. Per component: the English default is unchanged, the
 * attribute replaces it, {placeholders} are filled, and a runtime change
 * re-renders.
 */
import { fixture, html, expect, nextFrame } from '@open-wc/testing';
import '../lib/index.js';

const AR = {
  copy: 'نسخ', copied: 'تم النسخ', close: 'إغلاق', remove: 'إزالة {name}', loading: 'جارٍ البحث…', clear: 'مسح',
  steps: 'الخطوات', count: 'الخطوة {n} من {total}', sr: '، الخطوة {n} من {total}، {state}', current: 'الحالية',
};

async function frames(n = 2): Promise<void> {
  for (let i = 0; i < n; i++) await nextFrame();
}

const sr = (el: Element) => el.shadowRoot!;
const aria = (el: Element, sel: string) => sr(el).querySelector(sel)!.getAttribute('aria-label');

describe('built-in text attributes', () => {
  it('interpolate fills known keys, keeps unknown and prototype names', async () => {
    const { interpolate } = await import('../lib/utils/text.js');
    expect(interpolate('{n} of {total} {x} {constructor}', { n: 1, total: 3 })).to.equal('1 of 3 {x} {constructor}');
  });

  describe('ty-copy', () => {
    it('copy-label names the button; default English; runtime change re-renders', async () => {
      const el = (await fixture(html`<ty-copy value="x"></ty-copy>`)) as any;
      expect(aria(el, '.copy-button')).to.equal('Copy to clipboard');
      expect(el.copyLabel).to.equal('Copy to clipboard');
      el.copyLabel = AR.copy;
      await frames();
      expect(el.getAttribute('copy-label')).to.equal(AR.copy);
      expect(aria(el, '.copy-button')).to.equal(AR.copy);
    });

    it('copied-label after a copy', async () => {
      const original = (navigator as any).clipboard;
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.resolve() }, configurable: true });
      try {
        const el = (await fixture(html`<ty-copy value="x" copied-label=${AR.copied}></ty-copy>`)) as any;
        await el.copyToClipboard();
        await frames();
        expect(aria(el, '.copy-button')).to.equal(AR.copied);
      } finally {
        Object.defineProperty(navigator, 'clipboard', { value: original, configurable: true });
      }
    });
  });

  describe('ty-modal', () => {
    it('close-label names the close button', async () => {
      const el = (await fixture(html`<ty-modal><p>x</p></ty-modal>`)) as any;
      expect(aria(el, '.close-button')).to.equal('Close modal');
      el.setAttribute('close-label', AR.close);
      expect(aria(el, '.close-button')).to.equal(AR.close);
      expect(el.closeLabel).to.equal(AR.close);
    });
  });

  describe('ty-input', () => {
    it('show-/hide-password-label follow the toggle', async () => {
      const el = (await fixture(html`<ty-input type="password"></ty-input>`)) as any;
      await frames();
      const toggle = sr(el).querySelector('.password-toggle') as HTMLButtonElement;
      expect(toggle.getAttribute('aria-label')).to.equal('Show password');
      el.showPasswordLabel = 'إظهار';
      el.setAttribute('hide-password-label', 'إخفاء');
      await frames();
      expect(sr(el).querySelector('.password-toggle')!.getAttribute('aria-label')).to.equal('إظهار');
      (sr(el).querySelector('.password-toggle') as HTMLButtonElement).click();
      expect(sr(el).querySelector('.password-toggle')!.getAttribute('aria-label')).to.equal('إخفاء');
    });
  });

  describe('ty-tag', () => {
    it('remove-label names the dismiss button', async () => {
      const el = (await fixture(html`<ty-tag dismissible>x</ty-tag>`)) as any;
      await frames();
      expect(aria(el, '.tag-dismiss')).to.equal('Remove tag');
      el.removeLabel = 'إزالة';
      await frames();
      expect(aria(el, '.tag-dismiss')).to.equal('إزالة');
    });
  });

  describe('ty-select', () => {
    it('loading-, clear- and close-label; defaults unchanged', async () => {
      const el = (await fixture(html`<ty-select value="a"><ty-option value="a">A</ty-option></ty-select>`)) as any;
      await frames();
      expect(sr(el).querySelector('.dropdown-loading-text')!.textContent).to.equal('Searching…');
      expect(aria(el, '.select-clear')).to.equal('Clear selection');
      el.loadingLabel = AR.loading;
      el.setAttribute('clear-label', AR.clear);
      await frames();
      expect(sr(el).querySelector('.dropdown-loading-text')!.textContent).to.equal(AR.loading);
      expect(aria(el, '.select-clear')).to.equal(AR.clear);
    });

    describe('mobile', () => {
      let original: typeof window.matchMedia;
      beforeEach(() => {
        original = window.matchMedia;
        window.matchMedia = ((query: string) => ({
          matches: true, media: query, onchange: null,
          addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
        })) as unknown as typeof window.matchMedia;
      });
      afterEach(() => { window.matchMedia = original; });

      it('close-label and remove-label ({name}) on the mobile sheet', async () => {
        const el = (await fixture(html`<ty-select multiple value="a" close-label=${AR.close} remove-label=${AR.remove}>
          <ty-option value="a">ألف</ty-option></ty-select>`)) as any;
        await frames();
        expect(aria(el, '.mobile-close-button')).to.equal(AR.close);
        expect(aria(el, '.mobile-selected-chip')).to.equal('إزالة ألف');
      });

      it('default remove-label is "Remove {name}"', async () => {
        const el = (await fixture(html`<ty-select multiple value="a"><ty-option value="a">Alpha</ty-option></ty-select>`)) as any;
        await frames();
        expect(aria(el, '.mobile-close-button')).to.equal('Close');
        expect(aria(el, '.mobile-selected-chip')).to.equal('Remove Alpha');
      });
    });
  });

  describe('ty-selected-options', () => {
    it('remove-label reaches the default chips ({label} and {name} filled); unset keeps ty-tag\'s', async () => {
      const host = await fixture(html`<div>
        <ty-select id="sel" multiple value="a"><ty-option value="a">ألف</ty-option></ty-select>
        <ty-selected-options for="sel" remove-label="إزالة {label}"></ty-selected-options>
        <ty-selected-options for="sel" id="plain"></ty-selected-options></div>`);
      await frames();
      const [chip, plain] = Array.from(host.querySelectorAll('ty-tag')) as HTMLElement[];
      expect(aria(chip, '.tag-dismiss')).to.equal('إزالة ألف');
      expect(aria(plain, '.tag-dismiss')).to.equal('Remove tag');
      host.querySelector('ty-selected-options')!.setAttribute('remove-label', 'حذف {name}');
      await frames();
      expect(aria(host.querySelector('ty-tag')!, '.tag-dismiss')).to.equal('حذف ألف');
    });
  });

  describe('ty-file-upload', () => {
    const files = [new File(['a'], 'a.pdf'), new File(['b'], 'b.pdf')];
    async function add(el: any, list: File[]) {
      const input = sr(el).querySelector('.file-input') as HTMLInputElement;
      const dt = new DataTransfer();
      list.forEach((f) => dt.items.add(f));
      input.files = dt.files;
      input.dispatchEvent(new Event('change'));
      await frames();
    }
    const hint = (el: Element) => sr(el).querySelector('.upload-hint')!.textContent!.trim();

    it('defaults: English singular/plural, "Accepted: …", "Remove …"', async () => {
      const el = (await fixture(html`<ty-file-upload accept=".pdf" multiple></ty-file-upload>`)) as any;
      await frames();
      expect(sr(el).querySelector('.upload-sub-hint')!.textContent).to.equal('Accepted: .pdf');
      await add(el, files.slice(0, 1));
      expect(hint(el)).to.equal('1 file selected');
      await add(el, files);
      expect(hint(el)).to.equal('2 files selected');
      expect(aria(el, '.file-remove')).to.equal('Remove a.pdf');
    });

    it('attributes replace them, placeholders filled, runtime change re-renders', async () => {
      const el = (await fixture(html`<ty-file-upload accept=".pdf" multiple
        accepted-label="المقبول: {accept}" files-selected-label="{n} ملفات" remove-label="إزالة {name}"></ty-file-upload>`)) as any;
      await frames();
      expect(sr(el).querySelector('.upload-sub-hint')!.textContent).to.equal('المقبول: .pdf');
      await add(el, files);
      expect(hint(el)).to.equal('2 ملفات');
      expect(aria(el, '.file-remove')).to.equal('إزالة a.pdf');
      el.filesSelectedLabel = 'الملفات: {n}';
      await frames();
      expect(hint(el)).to.equal('الملفات: 2');
    });
  });

  describe('ty-date-picker / ty-calendar', () => {
    const nav = (cal: Element) => sr(cal).querySelector('ty-calendar-navigation')!;

    it('calendar nav labels: defaults, attributes, runtime change', async () => {
      const cal = (await fixture(html`<ty-calendar value="2026-03-12"></ty-calendar>`)) as any;
      await frames();
      expect(aria(nav(cal), '.nav-month-prev')).to.equal('Previous month');
      expect(aria(nav(cal), '.nav-month-next')).to.equal('Next month');
      expect(aria(nav(cal), '.nav-title')).to.equal('Choose month and year');
      cal.prevMonthLabel = 'الشهر السابق';
      cal.setAttribute('months-view-label', 'اختر الشهر والسنة');
      await frames();
      expect(aria(nav(cal), '.nav-month-prev')).to.equal('الشهر السابق');
      expect(aria(nav(cal), '.nav-title')).to.equal('اختر الشهر والسنة');
    });

    it('date picker: time/hours/minutes/no-date labels and nav labels passed on', async () => {
      const el = (await fixture(html`<ty-date-picker with-time></ty-date-picker>`)) as any;
      await frames();
      const q = (s: string) => sr(el).querySelector(s)!;
      expect(q('.time-section').getAttribute('aria-label')).to.equal('Time');
      expect(q('.time-hour').getAttribute('aria-label')).to.equal('Hours');
      expect(q('.time-minute').getAttribute('aria-label')).to.equal('Minutes');
      expect(q('.time-summary-date').textContent).to.equal('Pick a day');
      expect(q('.stub-text').textContent).to.equal('Select date...');

      Object.assign(el, { timeLabel: 'الوقت', hoursLabel: 'الساعات', minutesLabel: 'الدقائق', noDateLabel: 'اختر يومًا', placeholder: 'اختر تاريخًا', nextMonthLabel: 'الشهر التالي' });
      await frames();
      expect(q('.time-section').getAttribute('aria-label')).to.equal('الوقت');
      expect(q('.time-label').textContent).to.equal('الوقت');
      expect(q('.time-hour').getAttribute('aria-label')).to.equal('الساعات');
      expect(q('.time-minute').getAttribute('aria-label')).to.equal('الدقائق');
      expect(q('.time-summary-date').textContent).to.equal('اختر يومًا');
      expect(q('.stub-text').textContent).to.equal('اختر تاريخًا');
      expect(aria(nav(q('ty-calendar')), '.nav-month-next')).to.equal('الشهر التالي');
    });
  });

  describe('ty-wizard', () => {
    const wizard = (attrs = '') => {
      const host = document.createElement('div');
      host.style.width = '260px';
      host.innerHTML = `<ty-wizard active="b" completed="a" ${attrs}>
        <ty-step id="a" label="A">1</ty-step><ty-step id="b">2</ty-step><ty-step id="c" label="C">3</ty-step></ty-wizard>`;
      return host;
    };

    it('defaults: Steps, "Step 2 of 3", untitled "Step 2", sr text', async () => {
      const host = await fixture(wizard());
      const el = host.firstElementChild!;
      await frames();
      expect(aria(el, '.step-indicators')).to.equal('Steps');
      expect(sr(el).querySelector('.compact-count')!.textContent).to.equal('Step 2 of 3');
      expect(sr(el).querySelector('.compact-label')!.textContent).to.equal('Step 2');
      expect(sr(el).querySelector('[data-step-id="b"] .sr-only')!.textContent).to.equal(', step 2 of 3, current');
      expect(sr(el).querySelector('[data-step-id="a"] .sr-only')!.textContent).to.equal(', step 1 of 3, completed');
    });

    it('attributes replace them; runtime change re-renders', async () => {
      const host = await fixture(wizard(`steps-label="${AR.steps}" step-count-label="${AR.count}" step-sr-label="${AR.sr}" step-current-label="${AR.current}" untitled-step-label="الخطوة {n}"`));
      const el = host.firstElementChild as any;
      await frames();
      expect(aria(el, '.step-indicators')).to.equal(AR.steps);
      expect(sr(el).querySelector('.compact-count')!.textContent).to.equal('الخطوة 2 من 3');
      expect(sr(el).querySelector('.compact-label')!.textContent).to.equal('الخطوة 2');
      expect(sr(el).querySelector('[data-step-id="b"] .sr-only')!.textContent).to.equal('، الخطوة 2 من 3، الحالية');
      el.stepCountLabel = '{n}/{total}';
      await frames();
      expect(sr(el).querySelector('.compact-count')!.textContent).to.equal('2/3');
    });
  });

  describe('ty-tabs / ty-tab', () => {
    it('more-tabs-label names the overflow trigger ({n})', async () => {
      const host = await fixture(html`<div style="width:300px"><ty-tabs active="a" width="100%">
        ${['a', 'b', 'c', 'd', 'e'].map((id) => html`<ty-tab id=${id} label=${'Label ' + id.repeat(6)}>${id}</ty-tab>`)}
      </ty-tabs></div>`);
      const el = host.querySelector('ty-tabs') as any;
      await frames();
      expect(aria(el, '.tab-overflow-trigger')).to.equal('5 tabs');
      el.moreTabsLabel = '{n} علامات';
      await frames();
      expect(aria(el, '.tab-overflow-trigger')).to.equal('5 علامات');
    });

    it('load-error-label and retry-label: on ty-tabs, overridden per ty-tab', async () => {
      const host = await fixture(html`<div style="width:600px"><ty-tabs load-error-label="تعذر التحميل." retry-label="إعادة المحاولة">
        <ty-tab id="a" label="A">A</ty-tab><ty-tab id="b" label="B" lazy></ty-tab></ty-tabs></div>`);
      const el = host.querySelector('ty-tabs') as any;
      await frames();
      const b = el.querySelector('#b');
      (sr(el).querySelector('[data-tab-id="b"]') as HTMLElement).click();
      b.loadFailed();
      const msg = () => sr(b).querySelector('.tab-error-text')!.textContent;
      const retry = () => sr(b).querySelector('.tab-retry')!.textContent;
      expect(msg()).to.equal('تعذر التحميل.');
      expect(retry()).to.equal('إعادة المحاولة');
      b.retryLabel = 'أعد';
      expect(retry()).to.equal('أعد');
      el.setAttribute('load-error-label', 'خطأ');
      expect(msg()).to.equal('خطأ');
      el.removeAttribute('load-error-label');
      expect(msg()).to.equal("Couldn't load.");
    });
  });

  describe('ty-sortable', () => {
    it('picked-up-label replaces the announcement template', async () => {
      const el = (await fixture(html`<ty-sortable label="القائمة" picked-up-label="{item}: {position} من {total} في {list}">
        <div data-key="1" tabindex="0">أ</div><div data-key="2" tabindex="0">ب</div></ty-sortable>`)) as any;
      el._announce('pickedUp', { item: 'أ', position: 1, total: 2, list: 'القائمة' });
      await frames(1);
      expect(sr(el).querySelector('.live')!.textContent).to.equal('أ: 1 من 2 في القائمة');
    });
  });
});
