/** Regressions from the code review: RTL geometry, sortable shadow items, allow-create commas, label markup. */
import { fixture, html, expect, nextFrame } from '@open-wc/testing';
import '../lib/components/date-picker.js';
import '../lib/components/sortable.js';
import '../lib/components/select.js';
import '../lib/components/option.js';
import '../lib/components/calendar.js';
import '../lib/components/wizard.js';
import '../lib/components/step.js';

const frames = async (n = 3) => { for (let i = 0; i < n; i++) await nextFrame(); };

describe('review fixes', () => {
  for (const [dir, placement, edge] of [['rtl', 'bottom-end', 'left'], ['ltr', 'bottom-end', 'right'], ['rtl', 'bottom-start', 'right'], ['ltr', 'bottom-start', 'left']] as const) {
    it(`date-picker ${dir} ${placement}: calendar face is flush with the trigger's ${edge} edge`, async () => {
      const wrap = await fixture(html`<div dir=${dir} style="padding: 0 200px; width: 360px"><ty-date-picker placement=${placement} value="2026-07-17" style="width: 240px; display:block"></ty-date-picker></div>`);
      const el = wrap.querySelector('ty-date-picker') as any;
      const stub = el.shadowRoot.querySelector('.date-picker-stub') as HTMLElement;
      stub.click();
      await frames();
      const dialog = el.shadowRoot.querySelector('.calendar-dialog') as HTMLElement;
      const pad = parseFloat(getComputedStyle(dialog).paddingLeft);
      // the CSS box, not the rect: the entrance scale shrinks the rect
      const left = parseFloat(el.style.getPropertyValue('--ty-date-picker-x'));
      const d = { left, right: left + dialog.offsetWidth };
      const s = (el.shadowRoot.querySelector('.date-picker-stub') as HTMLElement).getBoundingClientRect();
      const face = edge === 'left' ? d.left + pad : d.right - pad;
      expect(Math.abs(face - s[edge])).to.be.below(1.5);
    });
  }

  it('sortable: a custom-element item with a button in its own shadow root still drags', async () => {
    if (!customElements.get('review-card')) {
      customElements.define('review-card', class extends HTMLElement {
        constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<button style="display:block;width:100%;height:40px">card</button><slot></slot>'; }
      });
    }
    const host = await fixture(html`<div style="padding:20px"></div>`);
    host.innerHTML = `<ty-sortable style="display:block;width:200px;--ty-sortable-duration:0ms">
      <review-card data-key="1"><button class="light">x</button></review-card><review-card data-key="2"></review-card></ty-sortable>`;
    await frames();
    const list = host.querySelector('ty-sortable')!;
    const starts: unknown[] = [];
    list.addEventListener('ty-sortable-start', (e) => starts.push(e));
    const press = (target: Element) => {
      const r = target.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const o = { bubbles: true, composed: true, cancelable: true, pointerId: 3, pointerType: 'mouse', isPrimary: true, button: 0 };
      target.dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: x, clientY: y }));
      for (let i = 1; i <= 5; i++) window.dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: x, clientY: y + i * 12 }));
      window.dispatchEvent(new PointerEvent('pointerup', { ...o, clientX: x, clientY: y + 60 }));
    };
    // light-DOM control in the item: still not a grip
    press(host.querySelector('button.light')!);
    await frames();
    expect(starts.length, 'light button').to.equal(0);
    press(host.querySelector('review-card')!.shadowRoot!.querySelector('button')!);
    await frames();
    expect(starts.length, 'item shadow button').to.equal(1);
  });

  async function createIn(sel: any, typed: string) {
    sel.shadowRoot.querySelector('.dropdown-search-input, .search-input, input')?.focus();
    (sel as any)._state.search = typed;
    return (sel as any).tryCreateFromSearch();
  }

  it('select allow-create: "a,b" selects the existing value "ab" instead of a duplicate', async () => {
    const sel = await fixture(html`<ty-select allow-create><ty-option value="ab">Alpha</ty-option></ty-select>`) as any;
    await createIn(sel, 'a,b');
    expect(sel.querySelectorAll('ty-option[value="ab"]').length).to.equal(1);
    expect(sel.value).to.equal('ab');
  });

  it('select allow-create: a listener setting an empty or existing value creates nothing', async () => {
    const sel = await fixture(html`<ty-select allow-create><ty-option value="x">X</ty-option></ty-select>`) as any;
    sel.addEventListener('create', (e: CustomEvent) => { e.detail.value = ','; }, { once: true });
    await createIn(sel, 'new');
    sel.addEventListener('create', (e: CustomEvent) => { e.detail.value = 'x'; }, { once: true });
    await createIn(sel, 'other');
    expect(sel.querySelectorAll('ty-option').length).to.equal(1);
    expect(sel.value).to.equal('x');
  });

  it('select and date-picker labels are text, not HTML', async () => {
    const payload = '<b data-pwn>x</b>';
    const wrap = await fixture(html`<div><ty-select required label=${payload}></ty-select><ty-date-picker required label=${payload}></ty-date-picker></div>`);
    await frames();
    for (const el of wrap.children) {
      const root = el.shadowRoot!;
      expect(!!root.querySelector('[data-pwn]'), el.localName).to.equal(false);
      expect(root.querySelector('.ty-field-label')!.textContent).to.contain(payload);
      expect(root.querySelector('.ty-field-label .required-icon'), `${el.localName} required`).to.exist;
    }
  });

  it('calendar today dot is centred under the number in RTL', async () => {
    const wrap = await fixture(html`<div dir="rtl"><ty-calendar style="width:320px"></ty-calendar></div>`);
    await frames();
    const find = (root: ParentNode): Element | null => root.querySelector('.calendar-day-cell.today')
      ?? [...root.querySelectorAll('*')].map((n) => n.shadowRoot && find(n.shadowRoot)).find(Boolean) ?? null;
    const cell = find(wrap.querySelector('ty-calendar')!.shadowRoot!)!;
    const after = getComputedStyle(cell, '::after');
    expect(after.marginLeft).to.equal('-2px');
    expect(after.marginRight).to.equal('0px');
  });

  it('wizard counts the connector margin in RTL when deciding compact', async () => {
    const steps = ['Account details', 'Billing address', 'Shipping options', 'Review order', 'Confirmation'];
    const mk = async (dir: string) => {
      const wrap = await fixture(html`<div dir=${dir} style="width:1400px"><ty-wizard active="Account-details">${steps.map((l) => html`<ty-step id=${l.replace(/ /g, '-')} label=${l}>${l}</ty-step>`)}</ty-wizard></div>`) as HTMLElement;
      await frames(4);
      return async (w: number) => {
        wrap.style.width = `${w}px`;
        await frames(4);
        return wrap.querySelector('ty-wizard')!.shadowRoot!.querySelector('.compact') !== null;
      };
    };
    const ltr = await mk('ltr');
    // narrowest width that still shows the full rail in LTR
    let lo = 200, hi = 1400;
    expect(await ltr(lo), 'compact when narrow').to.equal(true);
    expect(await ltr(hi), 'full when wide').to.equal(false);
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (await ltr(m)) lo = m; else hi = m; }
    const rtl = await mk('rtl');
    expect(await rtl(hi), `rtl at ${hi}`).to.equal(false);
    expect(await rtl(hi - 4), `rtl at ${hi - 4}`).to.equal(true);
  });
});
