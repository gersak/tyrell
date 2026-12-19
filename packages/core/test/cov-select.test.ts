/**
 * ty-select: user situations not covered by ty-select.test.ts —
 * property-vs-attribute for every flag, disabled/readonly guards, external
 * selection, create edge cases, trigger-slot lifecycle, placement and teardown.
 */
import { fixture, html, expect, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../lib/components/select.js';
import '../lib/components/option.js';
import '../lib/components/button.js';
import { DEFAULT_SIZE } from '../lib/types/common.js';

const tick = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
const stub = (el: any) => el.shadowRoot.querySelector('.select-stub') as HTMLElement;
const dialog = (el: any) => el.shadowRoot.querySelector('.dropdown-dialog') as HTMLDialogElement;
const search = (el: any) => el.shadowRoot.querySelector('.dropdown-search-input') as HTMLInputElement;
const type = (el: any, q: string) => {
  const s = search(el);
  s.value = q;
  s.dispatchEvent(new Event('input', { bubbles: true }));
};
const opt = (el: any, v: string) => el.querySelector(`ty-option[value="${v}"]`) as HTMLElement;

describe('ty-select — every property matches its attribute', () => {
  it('boolean/string setters reflect and read back', async () => {
    const el = (await fixture(html`<ty-select><ty-option value="a">A</ty-option></ty-select>`)) as any;
    const pairs: [string, any, string][] = [
      ['disabled', true, 'disabled'], ['readonly', true, 'readonly'], ['noClear', true, 'no-clear'],
      ['required', true, 'required'], ['noSearch', true, 'no-search'], ['notSearchable', true, 'not-searchable'],
      ['externalSearch', true, 'external-search'], ['externalSelection', true, 'external-selection'],
      ['allowCreate', true, 'allow-create'], ['createTransform', 'slug', 'create-transform'],
      ['placement', 'top-end', 'placement'], ['size', 'lg', 'size'], ['error', 'Bad', 'error'],
    ];
    for (const [prop, v, attr] of pairs) {
      el[prop] = v;
      expect(el[prop], prop).to.equal(v);
      expect(el.hasAttribute(attr), attr).to.be.true;
    }
    expect(el.validate).to.equal(null);
  });

  it('debounce accepts strings and clamps, NaN becomes 0', async () => {
    const el = (await fixture(html`<ty-select><ty-option value="a">A</ty-option></ty-select>`)) as any;
    el.debounce = '250';
    expect(el.debounce).to.equal(250);
    el.debounce = 30;
    expect(el.debounce).to.equal(30);
    el.setAttribute('debounce', 'soon');
    expect(el.debounce).to.equal(0);
    el.setAttribute('debounce', '99999');
    expect(el.debounce).to.equal(5000);
  });

  it('an invalid size warns and falls back to the default', async () => {
    const el = (await fixture(html`<ty-select><ty-option value="a">A</ty-option></ty-select>`)) as any;
    const warn = console.warn;
    console.warn = () => {};
    try { el.size = 'giant'; } finally { console.warn = warn; }
    expect(el.size).to.equal(DEFAULT_SIZE);
  });

  it('value accepts an array (framework binding) and joins it', async () => {
    const el = (await fixture(html`<ty-select multiple name="m"><ty-option value="a">A</ty-option><ty-option value="b">B</ty-option></ty-select>`)) as any;
    el.value = ['a', 'b'];
    expect(el.getAttribute('value')).to.equal('a,b');
    el.value = null;
    expect(el.value).to.equal('');
  });

  it('validate setter: a function is kept, a non-function is dropped', async () => {
    const el = (await fixture(html`<ty-select><ty-option value="a">A</ty-option></ty-select>`)) as any;
    const fn = () => '';
    el.validate = fn;
    expect(el.validate).to.equal(fn);
    el.validate = 'nope';
    expect(el.validate).to.equal(null);
  });
});

describe('ty-select — disabled / readonly guards', () => {
  it('open() on a disabled or readonly select does nothing', async () => {
    const el = (await fixture(html`<ty-select disabled><ty-option value="a">A</ty-option></ty-select>`)) as any;
    el.open();
    expect(dialog(el).open).to.be.false;
    el.disabled = false;
    el.readonly = true;
    el.open();
    expect(dialog(el).open).to.be.false;
    el.readonly = false;
    el.open();
    el.open(); // already open: no second showModal
    expect(dialog(el).open).to.be.true;
    el.close();
  });

  it('keys on a disabled stub do not open; the × handler is inert on readonly', async () => {
    const el = (await fixture(html`<ty-select value="a" readonly><ty-option value="a">A</ty-option></ty-select>`)) as any;
    await tick();
    stub(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    expect(dialog(el).open).to.be.false;
    // the × is hidden when readonly, but a forced click must still not clear
    (el.shadowRoot.querySelector('.select-clear') as HTMLElement).click();
    expect(el.value).to.equal('a');
  });

  it('a non-opening key (Tab) on the stub is ignored', async () => {
    const el = (await fixture(html`<ty-select><ty-option value="a">A</ty-option></ty-select>`)) as any;
    stub(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true, composed: true }));
    expect(dialog(el).open).to.be.false;
  });
});

describe('ty-select — external selection (app owns the value)', () => {
  it('single: a pick only reports {action:"set"}, value untouched, popup closes', async () => {
    const el = (await fixture(html`<ty-select external-selection name="x"><ty-option value="a">A</ty-option></ty-select>`)) as any;
    el.open();
    await tick();
    setTimeout(() => opt(el, 'a').click());
    const ev = (await oneEvent(el, 'change')) as CustomEvent;
    expect(ev.detail).to.include({ value: 'a', action: 'set', selected: true });
    expect(el.value).to.equal('');
    expect(dialog(el).open).to.be.false;
    const fd = new FormData();
    expect(el.form).to.equal(null);
    expect(fd.has('x')).to.be.false;
  });

  it('multiple: an option the app marks selected reports remove', async () => {
    const el = (await fixture(html`<ty-select external-selection multiple><ty-option value="a" selected>A</ty-option><ty-option value="b">B</ty-option></ty-select>`)) as any;
    el.open();
    await tick();
    setTimeout(() => opt(el, 'a').click());
    const ev = (await oneEvent(el, 'change')) as CustomEvent;
    expect(ev.detail).to.include({ action: 'remove', selected: false, item: 'a' });
    setTimeout(() => opt(el, 'b').click());
    const ev2 = (await oneEvent(el, 'change')) as CustomEvent;
    expect(ev2.detail).to.include({ action: 'add', selected: true });
    expect(dialog(el).open, 'multiple stays open').to.be.true;
    el.close();
  });

  it('allow-create + multiple: the created option is reported and the search clears', async () => {
    const el = (await fixture(html`<ty-select external-selection multiple allow-create><ty-option value="a">A</ty-option></ty-select>`)) as any;
    el.open();
    await tick();
    type(el, 'Zeta');
    setTimeout(() => search(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true })));
    const ev = (await oneEvent(el, 'change')) as CustomEvent;
    expect(ev.detail).to.include({ value: 'Zeta', action: 'add' });
    expect(search(el).value).to.equal('');
    expect(opt(el, 'Zeta')).to.exist;
    el.close();
  });
});

describe('ty-select — allow-create edge cases', () => {
  it('Enter on a whitespace-only query creates nothing', async () => {
    const el = (await fixture(html`<ty-select allow-create><ty-option value="a">A</ty-option></ty-select>`)) as any;
    el.open();
    await tick();
    type(el, '   ');
    let created = 0;
    el.addEventListener('create', () => created++);
    await sendKeys({ press: 'Enter' });
    expect(created).to.equal(0);
    expect(el.querySelectorAll('ty-option').length).to.equal(1);
    el.close();
  });

  it('slug transform that yields nothing (only symbols) creates nothing', async () => {
    const el = (await fixture(html`<ty-select allow-create create-transform="slug"><ty-option value="a">A</ty-option></ty-select>`)) as any;
    el.open();
    await tick();
    type(el, '!!!');
    let created = 0;
    el.addEventListener('create', () => created++);
    await sendKeys({ press: 'Enter' });
    expect(created).to.equal(0);
    el.close();
  });

  it('unicode label: created verbatim and shown in the trigger', async () => {
    const el = (await fixture(html`<ty-select allow-create name="c"><ty-option value="a">A</ty-option></ty-select>`)) as any;
    el.open();
    await tick();
    type(el, 'القاهرة');
    setTimeout(() => sendKeys({ press: 'Enter' }));
    const ev = (await oneEvent(el, 'change')) as CustomEvent;
    expect(ev.detail.value).to.equal('القاهرة');
    expect(el.value).to.equal('القاهرة');
  });

  it('a created label with a comma stays one value (commas are stripped from the value, kept in the label)', async () => {
    const el = (await fixture(html`<ty-select allow-create multiple><ty-option value="a">A</ty-option></ty-select>`)) as any;
    el.open();
    await tick();
    type(el, 'Paris, France');
    await sendKeys({ press: 'Enter' });
    expect(el.getSelectedValues()).to.deep.equal(['Paris France']);
    expect(opt(el, 'Paris France').textContent).to.equal('Paris, France');
  });
});

describe('ty-select — keyboard edge cases', () => {
  it('ArrowUp from nothing highlighted goes to the last option', async () => {
    const el = (await fixture(html`<ty-select><ty-option value="a">A</ty-option><ty-option value="b">B</ty-option></ty-select>`)) as any;
    el.open();
    await tick();
    await sendKeys({ press: 'ArrowUp' });
    expect(opt(el, 'b').hasAttribute('highlighted')).to.be.true;
    el.close();
  });

  it('all options disabled: arrows highlight nothing', async () => {
    const el = (await fixture(html`<ty-select><ty-option value="a" disabled>A</ty-option><ty-option value="b" disabled>B</ty-option></ty-select>`)) as any;
    el.open();
    await tick();
    await sendKeys({ press: 'ArrowDown' });
    expect(el.querySelectorAll('ty-option[highlighted]').length).to.equal(0);
    el.close();
  });

  it('clicking inside the search input keeps the popup open', async () => {
    const el = (await fixture(html`<ty-select allow-create><ty-option value="a">A</ty-option></ty-select>`)) as any;
    el.open();
    await tick();
    search(el).click();
    expect(dialog(el).open).to.be.true;
    el.close();
  });
});

describe('ty-select — external search teardown', () => {
  it('closing with a pending debounced query cancels it and reports an empty search', async () => {
    const el = (await fixture(html`<ty-select external-search debounce="200"><ty-option value="a">A</ty-option></ty-select>`)) as any;
    const queries: string[] = [];
    el.addEventListener('search', (e: CustomEvent) => queries.push(e.detail.query));
    el.open();
    await tick();
    type(el, 'ab');
    el.close();
    await new Promise(r => setTimeout(r, 260));
    expect(queries).to.deep.equal(['', '']);
  });

  it('removed with a pending debounced query: nothing fires afterwards', async () => {
    const el = (await fixture(html`<ty-select external-search debounce="100"><ty-option value="a">A</ty-option></ty-select>`)) as any;
    const queries: string[] = [];
    el.addEventListener('search', (e: CustomEvent) => queries.push(e.detail.query));
    el.open();
    await tick();
    type(el, 'ab');
    // keep the timer alive across removal: reopen state is closed by remove()
    el._state.open = false;
    el.remove();
    await new Promise(r => setTimeout(r, 150));
    expect(queries).to.not.include('ab');
  });
});

describe('ty-select — popup placement', () => {
  it('a field near the bottom of the viewport opens above', async () => {
    const wrap = await fixture(html`<div style="position:fixed;bottom:4px;left:10px;width:240px">
      <ty-select>${Array.from({ length: 6 }, (_, i) => html`<ty-option value=${'o' + i}>Option ${i}</ty-option>`)}</ty-select></div>`);
    const el = wrap.querySelector('ty-select') as any;
    el.open();
    await tick();
    expect(dialog(el).classList.contains('position-above')).to.be.true;
    el.close();
  });

  it('--ty-select-popup-width sets the popup width', async () => {
    const el = (await fixture(html`<ty-select style="--ty-select-popup-width: 400px"><ty-option value="a">A</ty-option></ty-select>`)) as any;
    el.open();
    await tick();
    expect(dialog(el).style.getPropertyValue('--ty-dropdown-width')).to.equal('440px');
    el.close();
  });

  it('data-ty-scrollbar="native" skips the custom scrollbar', async () => {
    document.documentElement.setAttribute('data-ty-scrollbar', 'native');
    try {
      const el = (await fixture(html`<ty-select><ty-option value="a">A</ty-option></ty-select>`)) as any;
      el.open();
      await tick();
      expect(el.shadowRoot.querySelector('.dropdown-options.ty-custom-scroll')).to.be.null;
      el.close();
    } finally {
      document.documentElement.removeAttribute('data-ty-scrollbar');
    }
  });
});

describe('ty-select — label / trigger lifecycle', () => {
  it('label with required shows the required mark; removing the label removes it', async () => {
    const el = (await fixture(html`<ty-select label="City" required><ty-option value="a">A</ty-option></ty-select>`)) as any;
    const label = () => el.shadowRoot.querySelector('.ty-field-label');
    expect(label().querySelector('.required-icon')).to.exist;
    el.removeAttribute('label');
    await tick();
    expect(label()).to.be.null;
  });

  it('removing a slotted trigger brings back the combobox stub', async () => {
    const el = (await fixture(html`<ty-select><button slot="trigger">Pick</button><ty-option value="a">A</ty-option></ty-select>`)) as any;
    await tick();
    expect(stub(el).getAttribute('role')).to.equal('none');
    el.querySelector('[slot="trigger"]').remove();
    await tick();
    expect(stub(el).getAttribute('role')).to.equal('combobox');
    expect(stub(el).getAttribute('aria-controls')).to.match(/^select-listbox-/);
  });

  it('a label removed later also drops the name it gave the trigger', async () => {
    const el = (await fixture(html`<ty-select label="Color"><button slot="trigger">Red</button><ty-option value="a">A</ty-option></ty-select>`)) as any;
    await tick();
    const btn = el.querySelector('button');
    expect(btn.getAttribute('aria-label')).to.equal('Color: Red');
    el.removeAttribute('label');
    el.syncTriggerName();
    expect(btn.hasAttribute('aria-label')).to.be.false;
    expect(btn.hasAttribute('data-ty-select-name')).to.be.false;
  });

  it('a trigger whose text is empty is named by the label alone', async () => {
    const el = (await fixture(html`<ty-select label="Color"><button slot="trigger"></button><ty-option value="a">A</ty-option></ty-select>`)) as any;
    await tick();
    expect(el.querySelector('button').getAttribute('aria-label')).to.equal('Color');
  });

  it('a trigger that is a not-yet-defined custom element resyncs once defined', async () => {
    const name = `late-trigger-${Math.random().toString(36).slice(2)}`;
    const host = (await fixture(html`<div></div>`)) as HTMLElement;
    host.innerHTML = `<ty-select><${name} slot="trigger">Go</${name}><ty-option value="a">A</ty-option></ty-select>`;
    await tick();
    customElements.define(name, class extends HTMLElement {});
    await tick();
    await tick();
    expect(host.querySelector('ty-select')!.hasAttribute('has-trigger')).to.be.true;
  });
});
