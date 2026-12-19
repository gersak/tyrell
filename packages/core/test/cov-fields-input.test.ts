import { fixture, html, expect, nextFrame, oneEvent, aTimeout } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../lib/components/input.js';
import '../lib/components/button.js';
import { DEFAULT_SIZE } from '../lib/types/common.js';

// ty-input: real user situations not covered by ty-input.test.ts —
// properties vs attributes, numeric formatting round-trips, debounce,
// label/error/type re-renders, disconnect, form submit / reset.

const inner = (el: any) => el.shadowRoot.querySelector('input') as HTMLInputElement;
const mk = async (markup: string) => {
  const host = await fixture<HTMLDivElement>(`<div>${markup}</div>` as any);
  await nextFrame();
  return host.firstElementChild as any;
};
const typeInto = async (el: any, text: string) => {
  inner(el).focus();
  await sendKeys({ type: text });
};

describe('cov-fields ty-input — properties reflect to attributes and render', () => {
  it('every string/boolean setter reflects and re-renders the inner input', async () => {
    const el = await mk('<ty-input></ty-input>');
    el.name = 'email';
    el.placeholder = 'you@example.com';
    el.label = 'Email';
    el.disabled = true;
    el.size = 'lg';
    el.flavor = 'success';
    el.currency = 'EUR';
    el.locale = 'de-DE';
    el.precision = 2;
    el.debounce = 50;
    el.type = 'email';
    expect(el.getAttribute('name')).to.equal('email');
    expect(el.getAttribute('placeholder')).to.equal('you@example.com');
    expect(el.getAttribute('label')).to.equal('Email');
    expect(el.hasAttribute('disabled')).to.equal(true);
    expect(el.getAttribute('size')).to.equal('lg');
    expect(el.getAttribute('flavor')).to.equal('success');
    expect(el.getAttribute('currency')).to.equal('EUR');
    expect(el.getAttribute('locale')).to.equal('de-DE');
    expect(el.getAttribute('precision')).to.equal('2');
    expect(el.getAttribute('debounce')).to.equal('50');
    expect(el.type).to.equal('email');
    expect(el.size).to.equal('lg');
    expect(el.currency).to.equal('EUR');
    expect(el.locale).to.equal('de-DE');
    expect(el.precision).to.equal(2);
    expect(el.debounce).to.equal(50);
    const i = inner(el);
    expect(i.name).to.equal('email');
    expect(i.placeholder).to.equal('you@example.com');
    expect(i.disabled).to.equal(true);
    expect(i.type).to.equal('email');
    expect(i.inputMode).to.equal('email');
    expect(i.getAttribute('aria-label')).to.equal('Email');
    expect(el.shadowRoot.querySelector('.ty-field-label').textContent).to.contain('Email');
    el.disabled = false;
    expect(i.disabled).to.equal(false);
    expect(i.hasAttribute('disabled')).to.equal(false);
  });

  it('inputmode follows the type: tel, url, numeric types decimal, text none', async () => {
    const el = await mk('<ty-input type="tel"></ty-input>');
    expect(inner(el).inputMode).to.equal('tel');
    el.type = 'url';
    expect(inner(el).inputMode).to.equal('url');
    el.type = 'currency';
    expect(inner(el).inputMode).to.equal('decimal');
    expect(inner(el).type).to.equal('text');
    el.type = 'text';
    expect(inner(el).hasAttribute('inputmode')).to.equal(false);
  });

  it('invalid type / size fall back with a warning', async () => {
    const warn = console.warn;
    const warnings: string[] = [];
    console.warn = (m: string) => warnings.push(String(m));
    try {
      const el = await mk('<ty-input type="date" size="huge"></ty-input>');
      expect(el.type).to.equal('text');
      expect(el.size).to.equal(DEFAULT_SIZE);
      expect(warnings.some((w) => w.includes("Invalid type 'date'"))).to.equal(true);
      expect(warnings.some((w) => w.includes("Invalid size 'huge'"))).to.equal(true);
    } finally {
      console.warn = warn;
    }
  });

  it('precision and debounce attributes are clamped and parsed', async () => {
    const el = await mk('<ty-input type="number" precision="42" debounce="99999"></ty-input>');
    expect(el.precision).to.equal(10);
    expect(el.debounce).to.equal(5000);
    el.setAttribute('precision', 'abc');
    expect(el.precision).to.equal(undefined);
    el.setAttribute('debounce', 'abc');
    expect(el.debounce).to.equal(0);
    el.setAttribute('precision', '1.9');
    expect(el.precision).to.equal(1);
    el.removeAttribute('precision');
    expect(el.precision).to.equal(undefined);
  });

  it('label added after first render, changed, removed and re-added', async () => {
    const el = await mk('<ty-input></ty-input>');
    expect(!!el.shadowRoot.querySelector('.ty-field-label')).to.equal(false);
    el.label = 'First';
    const lbl = el.shadowRoot.querySelector('.ty-field-label') as HTMLElement;
    expect(lbl.textContent).to.contain('First');
    // label sits before the wrapper
    expect(lbl.nextElementSibling!.classList.contains('input-wrapper')).to.equal(true);
    el.required = true;
    expect(!!lbl.querySelector('.required-icon')).to.equal(true);
    el.label = 'Second';
    expect(lbl.textContent).to.contain('Second');
    expect(lbl.style.display).to.equal('flex');
    el.label = '';
    expect(lbl.style.display).to.equal('none');
    expect(inner(el).hasAttribute('aria-label')).to.equal(false);
    el.label = 'Back';
    expect(lbl.style.display).to.equal('flex');
  });

  it('error added, updated and removed after first render', async () => {
    const el = await mk('<ty-input></ty-input>');
    el.error = 'Bad';
    expect(el.shadowRoot.querySelector('.error-message').textContent).to.equal('Bad');
    expect(el.shadowRoot.querySelector('.input-wrapper').classList.contains('error')).to.equal(true);
    el.error = 'Worse';
    expect(el.shadowRoot.querySelector('.error-message').textContent).to.equal('Worse');
    el.error = '';
    expect(!!el.shadowRoot.querySelector('.error-message')).to.equal(false);
  });

  it('unicode and long values round-trip through property, attribute and form value', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-input name="n"></ty-input></form>`);
    const el = form.querySelector('ty-input') as any;
    const v = 'مرحبا 👋 Grüße — ' + 'x'.repeat(2000);
    el.value = v;
    expect(el.value).to.equal(v);
    expect(inner(el).value).to.equal(v);
    expect(new FormData(form).get('n')).to.equal(v);
    el.setAttribute('value', 'שלום');
    expect(el.value).to.equal('שלום');
    expect(new FormData(form).get('n')).to.equal('שלום');
    el.value = null;
    expect(el.value).to.equal('');
    expect(new FormData(form).get('n')).to.equal('');
  });

  it('value=/placeholder= with a double quote survive the first render', async () => {
    const host = document.createElement('div');
    host.innerHTML = `<ty-input value='Say "hi" &amp; bye' placeholder='e.g. "Ada"'></ty-input>`;
    document.body.appendChild(host);
    await nextFrame();
    const el = host.firstElementChild as any;
    expect(el.value).to.equal('Say "hi" & bye');
    expect(inner(el).value).to.equal('Say "hi" & bye');
    expect(inner(el).placeholder).to.equal('e.g. "Ada"');
    host.remove();
  });

  it('label / error text is shown as text, not parsed as HTML', async () => {
    const el = await mk('<ty-input></ty-input>');
    el.setAttribute('label', '<b id="x">Bold</b>');
    el.setAttribute('error', '<i id="y">oops</i>');
    expect(!!el.shadowRoot.querySelector('#x')).to.equal(false);
    expect(!!el.shadowRoot.querySelector('#y')).to.equal(false);
    expect(el.shadowRoot.querySelector('.ty-field-label').textContent).to.equal('<b id="x">Bold</b>');
    // first render too, with the required mark kept
    const first = await mk(`<ty-input required label='<b id="x">A</b>' error='<i id="y">B</i>'></ty-input>`);
    expect(!!first.shadowRoot.querySelector('#x, #y')).to.equal(false);
    expect(first.shadowRoot.querySelector('.error-message').textContent).to.equal('<i id="y">B</i>');
    expect(!!first.shadowRoot.querySelector('.ty-field-label .required-icon svg')).to.equal(true);
  });
});

describe('cov-fields ty-input — numeric formatting', () => {
  it('currency: formatted at rest, raw on focus, reformatted on blur', async () => {
    const el = await mk('<ty-input type="currency" currency="EUR" locale="de-DE" value="1234.5"></ty-input>');
    expect(inner(el).value).to.equal('1.234,50 €');
    expect(el.value).to.equal('1234.5');
    inner(el).focus();
    await nextFrame();
    expect(inner(el).value).to.equal('1234.5');
    expect(el.shadowRoot.querySelector('.input-wrapper').classList.contains('focused')).to.equal(true);
    inner(el).blur();
    expect(inner(el).value).to.equal('1.234,50 €');
  });

  it('percent shows value/100; compact; number with precision 0 rounds the stored value', async () => {
    const pct = await mk('<ty-input type="percent" value="12.5" precision="1"></ty-input>');
    expect(inner(pct).value).to.equal('12.5%');
    const cmp = await mk('<ty-input type="compact" locale="en-US" value="1500000"></ty-input>');
    expect(inner(cmp).value).to.equal('1.5M');
    const num = await mk('<ty-input type="number" precision="0" value="3.7"></ty-input>');
    expect(num.value).to.equal('4');
    expect(inner(num).value).to.equal('4');
  });

  it('typing a localized number parses to the plain numeric value (form + detail)', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-input name="amt" type="currency" locale="en-US"></ty-input></form>`);
    const el = form.querySelector('ty-input') as any;
    await nextFrame();
    const seen: any[] = [];
    el.addEventListener('change', (e: any) => seen.push(e.detail));
    await typeInto(el, '1.234,56');
    expect(el.value).to.equal('1234.56');
    expect(new FormData(form).get('amt')).to.equal('1234.56');
    inner(el).blur();
    expect(seen.length).to.equal(1);
    expect(seen[0].value).to.equal(1234.56);
    expect(inner(el).value).to.equal('$1,234.56');
  });

  it('change event from a user edit carries formattedValue (native change fires before blur clears focus)', async () => {
    const el = await mk('<ty-input type="currency" locale="en-US"></ty-input>');
    const seen: any[] = [];
    el.addEventListener('change', (e: any) => e.detail && seen.push(e.detail));
    await typeInto(el, '12');
    inner(el).blur();
    expect(seen[0].formattedValue).to.equal('$12.00');
  });

  it('changing type re-parses the current value', async () => {
    const el = await mk('<ty-input value="12abc"></ty-input>');
    expect(el.value).to.equal('12abc');
    el.type = 'number';
    expect(el.value).to.equal('12');
  });

  it('locale is inherited from an ancestor lang= when not set', async () => {
    const el = await mk('<div lang="de-DE"><ty-input type="number" value="1234.5"></ty-input></div>');
    const input = el.querySelector('ty-input') as any;
    expect(input.locale).to.equal('de-DE');
  });

  it('ancestor lang change re-renders through the locale observer without error', async () => {
    const wrap = await mk('<div lang="en-US"><ty-input type="number" value="1234.5" locale="en-US"></ty-input></div>');
    const el = wrap.querySelector('ty-input') as any;
    wrap.setAttribute('lang', 'fr-FR');
    await aTimeout(0);
    expect(inner(el).value).to.equal('1,234.5');
  });
});

describe('cov-fields ty-input — debounce', () => {
  it('input/change events wait for the debounce, keep only the last, carry the latest raw value', async () => {
    const el = await mk('<ty-input debounce="400"></ty-input>');
    const inputs: any[] = [];
    el.addEventListener('input', (e: any) => e.detail && inputs.push(e.detail));
    await typeInto(el, 'abc');
    expect(inputs.length).to.equal(0);
    await aTimeout(500);
    expect(inputs.length).to.equal(1);
    expect(inputs[0].rawValue).to.equal('abc');
    // a change pending at debounce fires after the delay
    const changes: any[] = [];
    el.addEventListener('change', (e: any) => changes.push(e.detail));
    const i = inner(el);
    i.dispatchEvent(new Event('change'));
    i.dispatchEvent(new Event('change'));
    expect(changes.length).to.equal(0);
    await aTimeout(500);
    expect(changes.length).to.equal(1);
  });

  it('blur flushes pending debounced input and change immediately', async () => {
    const el = await mk('<ty-input debounce="1000"></ty-input>');
    const got: string[] = [];
    el.addEventListener('input', (e: any) => e.detail && got.push('input:' + e.detail.rawValue));
    el.addEventListener('change', (e: any) => e.detail && got.push('change:' + e.detail.rawValue));
    await typeInto(el, 'hi');
    inner(el).dispatchEvent(new Event('change'));
    inner(el).blur();
    expect(got).to.deep.equal(['input:hi', 'change:hi']);
  });

  it('disconnect and form reset cancel pending debounced events', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-input debounce="500"></ty-input></form>`);
    const el = form.querySelector('ty-input') as any;
    await nextFrame();
    const got: string[] = [];
    el.addEventListener('input', (e: any) => e.detail && got.push('input'));
    el.addEventListener('change', (e: any) => e.detail && got.push('change'));
    // programmatic edit without focus: a blur would flush (by design) before reset/removal
    const edit = (v: string) => { inner(el).value = v; inner(el).dispatchEvent(new Event('input')); inner(el).dispatchEvent(new Event('change')); };
    edit('x');
    form.reset();
    await aTimeout(600);
    expect(got).to.deep.equal([]);
    edit('y');
    el.remove();
    await aTimeout(600);
    expect(got).to.deep.equal([]);
    // put back: listeners come back, typing still works
    form.appendChild(el);
    await nextFrame();
    el.debounce = 0;
    await typeInto(el, 'z');
    expect(got).to.deep.equal(['input']);
  });
});

describe('cov-fields ty-input — type switch after render', () => {
  it('type switched to password after render gets a reveal toggle', async () => {
    const el = await mk('<ty-input></ty-input>');
    el.type = 'password';
    expect(inner(el).type).to.equal('password');
    expect(!!el.shadowRoot.querySelector('.password-toggle')).to.equal(true);
  });

  it('type switched away from password after render drops the reveal toggle', async () => {
    const el = await mk('<ty-input type="password"></ty-input>');
    el.type = 'text';
    expect(inner(el).type).to.equal('text');
    expect(!!el.shadowRoot.querySelector('.password-toggle')).to.equal(false);
  });
});

describe('cov-fields ty-input — implicit submission', () => {
  it('Enter clicks a ty-button submitter through its inner button', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form @submit=${(e: Event) => e.preventDefault()}>
        <ty-input name="a"></ty-input>
        <ty-button>Go</ty-button>
      </form>`);
    await nextFrame();
    const btn = form.querySelector('ty-button') as any;
    let clicked = 0;
    btn.addEventListener('click', () => clicked++);
    const el = form.querySelector('ty-input') as any;
    inner(el).focus();
    await sendKeys({ press: 'Enter' });
    expect(clicked).to.be.greaterThan(0);
  });

  it('Enter outside a form, or with modifiers already handled, does nothing', async () => {
    const el = await mk('<ty-input></ty-input>');
    inner(el).focus();
    await sendKeys({ press: 'Enter' });
    const ev = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    ev.preventDefault();
    inner(el).dispatchEvent(ev);
    expect(el.value).to.equal('');
  });

  it('two text fields and no submitter: Enter does not submit', async () => {
    let submitted = 0;
    const form = await fixture<HTMLFormElement>(html`
      <form @submit=${(e: Event) => { e.preventDefault(); submitted++; }}>
        <ty-input name="a"></ty-input><input name="b">
      </form>`);
    await nextFrame();
    inner(form.querySelector('ty-input'))!.focus();
    await sendKeys({ press: 'Enter' });
    expect(submitted).to.equal(0);
  });
});

describe('cov-fields ty-input — form reset and disabled', () => {
  it('reset restores the attribute value and re-formats', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-input name="n" type="number" value="5"></ty-input></form>`);
    const el = form.querySelector('ty-input') as any;
    await nextFrame();
    inner(el).focus();
    await sendKeys({ press: 'End' });
    await sendKeys({ type: '00' });
    expect(el.value).to.equal('500');
    inner(el).blur();
    form.reset();
    expect(el.value).to.equal('5');
    expect(inner(el).value).to.equal('5');
    expect(new FormData(form).get('n')).to.equal('5');
  });

  it('disabled: not submitted, not validated, cannot be typed into', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-input name="n" required disabled value="v"></ty-input></form>`);
    const el = form.querySelector('ty-input') as any;
    await nextFrame();
    expect(new FormData(form).has('n')).to.equal(false);
    expect(el.checkValidity()).to.equal(true);
    expect(inner(el).disabled).to.equal(true);
    expect(el.shadowRoot.querySelector('.input-wrapper').classList.contains('disabled')).to.equal(true);
  });

  it('focus/blur re-dispatch as composed events with detail.originalEvent', async () => {
    const el = await mk('<ty-input></ty-input>');
    const f = oneEvent(el, 'focus');
    el.focus();
    const fe: any = await f;
    expect(fe.detail.originalEvent).to.be.instanceOf(FocusEvent);
    const b = oneEvent(el, 'blur');
    inner(el).blur();
    const be: any = await b;
    expect(be.detail.originalEvent).to.be.instanceOf(FocusEvent);
  });

  it('size attribute is exposed on the host for CSS; same value twice is a no-op', async () => {
    const el = await mk('<ty-input size="xs"></ty-input>');
    let changes = 0;
    el.addEventListener('prop:change', () => changes++);
    el.value = 'a';
    el.value = 'a';
    expect(changes).to.equal(1);
    expect(el.size).to.equal('xs');
  });
});

describe('cov-fields ty-input — constraint setters and defensive paths', () => {
  it('min / max / maxLength / tooLongMessage setters accept null and numbers', async () => {
    const el = await mk('<ty-input type="number"></ty-input>');
    el.min = 1;
    el.max = 10;
    expect(el.getAttribute('min')).to.equal('1');
    expect(el.getAttribute('max')).to.equal('10');
    el.value = '20';
    expect(el.validity.rangeOverflow).to.equal(true);
    el.min = null;
    el.max = null;
    expect(el.validity.valid).to.equal(true);
    const t = await mk('<ty-input required label="Name"></ty-input>');
    t.maxLength = 3;
    t.tooLongMessage = 'max {maxlength}';
    t.value = 'abcd';
    expect(t.validationMessage).to.equal('max 3');
    t.maxLength = -1;
    t.tooLongMessage = null;
    expect(t.maxLength).to.equal(-1);
    expect(t.validity.valid).to.equal(true);
    expect(t.validate).to.equal(null);
    expect(!!t.shadowRoot.querySelector('.ty-field-label .required-icon')).to.equal(true);
  });

  it('listener setup / teardown guards never throw', async () => {
    const el = await mk('<ty-input></ty-input>');
    el.setupEventListeners(); // already set up: no-op
    el.removeEventListeners();
    el.removeEventListeners(); // nothing to remove
    const warn = console.warn;
    let warned = false;
    console.warn = () => { warned = true; };
    try {
      el.shadowRoot.querySelector('input').remove();
      el.setupEventListeners();
      el._listenersSetup = true;
      el.removeEventListeners();
    } finally { console.warn = warn; }
    expect(warned).to.equal(true);
    const detached = document.createElement('ty-input') as any;
    detached.removeEventListeners();
  });
});
