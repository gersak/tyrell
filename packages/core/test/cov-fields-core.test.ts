import { fixture, html, expect, nextFrame, aTimeout } from '@open-wc/testing';
import { sendMouse, resetMouse } from '@web/test-runner-commands';
import { TyComponent } from '../lib/base/ty-component.js';
import { PropertyManager, coerceBoolean } from '../lib/utils/property-manager.js';
import {
  capturePreSetProperties, getCapturedValues, applyPreSetProperties, captureAndApplyProperties,
} from '../lib/utils/property-capture.js';
import { liftProperties, upgradeProperties } from '../lib/utils/upgrade-properties.js';
import { formatNumber, parseNumericValue, shouldFormat } from '../lib/utils/number-format.js';
import {
  ValidityController, nativeMessage, nativeValidity, toLimit, lengthValidity, withValidator, asSubmitAttempt,
} from '../lib/utils/validity.js';
import '../lib/components/input.js';

// Field infrastructure shared by every form component: the TyComponent base,
// PropertyManager, property capture/upgrade, number formatting, validity.

// ---------------------------------------------------------------- fixtures
class CovField extends (TyComponent as any) {
  static properties = {
    value: { type: 'string', default: '', formValue: true, visual: true, emitChange: true },
    on: { type: 'boolean', default: false, visual: true },
    count: { type: 'number', default: 1 },
    data: { type: 'object', default: () => ({ a: 1 }) },
    list: { type: 'array' },
    fooBar: { type: 'string', default: 'x' },
    error: { type: 'string', default: '' },
    plain: { type: 'string' },
  };
  renders = 0;
  render() { this.renders++; }
  get value() { return this.getProperty('value'); }
  set value(v: any) { this.setProperty('value', v); }
}
customElements.define('cov-field', CovField);

class CovLabelled extends (TyComponent as any) {
  static properties = { checked: { type: 'boolean', default: false } };
  static labelClicks = true;
  render() {
    if (!this.shadowRoot.querySelector('span')) this.shadowRoot.innerHTML = '<span role="checkbox">x</span>';
  }
}
customElements.define('cov-labelled', CovLabelled);

class CovPlain extends (TyComponent as any) {
  static formAssociated = false;
  static properties = {};
  render() {}
}
customElements.define('cov-plain', CovPlain);

// ---------------------------------------------------------------- TyComponent
describe('cov-fields TyComponent', () => {
  it('reflects property writes to kebab-case attributes by type', async () => {
    const el = (await fixture(html`<cov-field></cov-field>`)) as any;
    el.setProperty('on', true);
    expect(el.getAttribute('on')).to.equal('');
    el.setProperty('on', false);
    expect(el.hasAttribute('on')).to.equal(false);
    el.setProperty('data', { b: 2 });
    expect(el.getAttribute('data')).to.equal('{"b":2}');
    el.setProperty('fooBar', 'y');
    expect(el.getAttribute('foo-bar')).to.equal('y');
    el.setProperty('plain', 'p');
    el.setProperty('plain', null);
    expect(el.hasAttribute('plain')).to.equal(false);
    el.setProperty('count', 7);
    expect(el.getAttribute('count')).to.equal('7');
    expect((CovField as any).observedAttributes).to.include('foo-bar');
  });

  it('attribute → property: kebab name, same value no-op, prop:change and render only for visual', async () => {
    const el = (await fixture(html`<cov-field></cov-field>`)) as any;
    const events: any[] = [];
    el.addEventListener('prop:change', (e: any) => events.push(e.detail));
    const r0 = el.renders;
    el.setAttribute('foo-bar', 'z');
    expect(el.getProperty('fooBar')).to.equal('z');
    expect(el.renders).to.equal(r0); // fooBar not visual
    el.setAttribute('value', 'v');
    expect(el.renders).to.equal(r0 + 1);
    expect(events).to.deep.equal([{ property: 'value', oldValue: '', newValue: 'v' }]);
    el.setAttribute('value', 'v'); // same
    expect(events.length).to.equal(1);
    el.setAttribute('count', 'not a number');
    expect(el.getProperty('count')).to.equal(1);
  });

  it('form value defaults to the value property; reset restores the declared attribute', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><cov-field name="f" value="init"></cov-field></form>`);
    const el = form.querySelector('cov-field') as any;
    expect(el.getFormValue()).to.equal('init');
    el.value = 'changed';
    expect(new FormData(form).get('f')).to.equal('changed');
    el.setAttribute('value', 'server'); // markup updated by the server: new reset default
    el.value = 'typed';
    form.reset();
    expect(el.value).to.equal('server');
    expect(el.form).to.equal(form);
  });

  it('properties set before upgrade: plain props without accessors go through setProperty', async () => {
    const el = document.createElement('div').appendChild(document.createElement('cov-field')) as any;
    // already upgraded (defined) — emulate a pre-upgrade own property
    const raw = document.createElement('cov-field-late') as any;
    raw.plain = 'pre';
    raw.value = 'v0';
    raw.list = undefined;
    class Late extends CovField {}
    customElements.define('cov-field-late', Late);
    customElements.upgrade(raw);
    document.body.appendChild(raw);
    expect(raw.getProperty('plain')).to.equal('pre');
    expect(raw.value).to.equal('v0');
    raw.remove();
    expect(el).to.exist;
  });

  it('validity API on a form-associated host; inert on a non-form-associated one', async () => {
    const el = (await fixture(html`<cov-field></cov-field>`)) as any;
    el.setCustomValidity('nope');
    expect(el.validity.customError).to.equal(true);
    expect(el.validationMessage).to.equal('nope');
    expect(el.willValidate).to.equal(true);
    expect(el.checkValidity()).to.equal(false);
    el.setCustomValidity('');
    expect(el.checkValidity()).to.equal(true);
    expect(el.reportValidity()).to.equal(true);

    const plain = (await fixture(html`<cov-plain></cov-plain>`)) as any;
    expect(plain.validity).to.equal(undefined);
    expect(plain.validationMessage).to.equal('');
    expect(plain.willValidate).to.equal(false);
    expect(plain.checkValidity()).to.equal(true);
    expect(plain.reportValidity()).to.equal(true);
    plain.setCustomValidity('x');
    plain.revealValidity();
    plain.remove();
  });

  it('applyLabelName: from <label for>, from a wrapping label (minus the control), or removed', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <label for="a">  For label  </label><cov-labelled id="a"></cov-labelled>
        <label>Wrapping <cov-labelled id="b"></cov-labelled> text</label>
        <cov-labelled id="c"></cov-labelled>
      </div>`);
    const [a, b, c] = ['a', 'b', 'c'].map((id) => wrap.querySelector('#' + id) as any);
    const role = (el: any) => el.shadowRoot.querySelector('span');
    a.applyLabelName(role(a));
    b.applyLabelName(role(b));
    role(c).setAttribute('aria-label', 'stale');
    c.applyLabelName(role(c));
    expect(role(a).getAttribute('aria-label')).to.equal('For label');
    expect(role(b).getAttribute('aria-label')).to.equal('Wrapping  text');
    expect(role(c).hasAttribute('aria-label')).to.equal(false);
    // a label pointing elsewhere (for=) gives no internals.labels: the wrapping label text is read directly
    const lp = await fixture<HTMLDivElement>(html`<div><label for="elsewhere">Plain <cov-labelled></cov-labelled></label><input id="elsewhere"></div>`);
    const span = document.createElement("span");
    (lp.querySelector("cov-labelled") as any).applyLabelName(span);
    expect(span.getAttribute("aria-label")).to.equal("Plain");
  });

  it('labelClicks: a click inside the shadow followed by the label-forwarded host click counts once', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<label><span>L</span><cov-labelled></cov-labelled></label>`);
    const el = wrap.querySelector('cov-labelled') as any;
    let clicks = 0;
    el.addEventListener('click', () => clicks++);
    const span = el.shadowRoot.querySelector('span');
    const r = span.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] });
    // emulate Firefox's forwarded duplicate: same coordinates, targeted at the host
    const ev = new MouseEvent('click', { bubbles: true, composed: true, clientX: Math.round(r.x + r.width / 2), clientY: Math.round(r.y + r.height / 2) });
    const before = clicks;
    // a direct shadow click, then the forward in the same task
    span.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: 5, clientY: 5 }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: 5, clientY: 5 }));
    expect(clicks - before).to.equal(1);
    el.dispatchEvent(ev); // unrelated coordinates: kept
    expect(clicks - before).to.equal(2);
    await aTimeout(0);
    await resetMouse();
    // a click elsewhere is ignored by the watcher
    document.body.click();
  });

  it('base hooks are safe no-ops', async () => {
    const el = (await fixture(html`<cov-plain></cov-plain>`)) as any;
    el.onPropertiesChanged([]);
    el.onConnect();
    el.onDisconnect();
    el.onFormReset();
    el._handlePropertyChanges([]);
    expect(TyComponent.prototype.getFormValue.call({ props: { get: () => undefined } })).to.equal(null);
  });
});

// ---------------------------------------------------------------- PropertyManager
describe('cov-fields PropertyManager', () => {
  const warns = () => {
    const w = console.warn;
    const out: string[] = [];
    console.warn = (...a: any[]) => out.push(a.map(String).join(' '));
    return { out, restore: () => (console.warn = w) };
  };

  it('coerces booleans, numbers, strings, JSON objects/arrays', () => {
    const pm = new PropertyManager({
      b: { type: 'boolean', default: false },
      n: { type: 'number', default: 5 },
      n0: { type: 'number' },
      s: { type: 'string' },
      o: { type: 'object' },
      a: { type: 'array' },
      odef: { type: 'object', default: () => ({ d: 1 }) },
      x: { type: 'weird' as any },
    });
    expect(pm.get('n')).to.equal(5);
    pm.updateProperty('b', '');
    expect(pm.get('b')).to.equal(true);
    pm.updateProperty('b', ' FALSE ');
    expect(pm.get('b')).to.equal(false);
    pm.updateProperty('b', 'yes');
    expect(pm.get('b')).to.equal(true);
    pm.updateProperty('b', '0');
    expect(pm.get('b')).to.equal(false);
    pm.updateProperty('b', 1);
    expect(pm.get('b')).to.equal(true);
    pm.updateProperty('n', 'abc');
    expect(pm.get('n')).to.equal(5);
    pm.updateProperty('n0', 'abc');
    expect(pm.get('n0')).to.equal(0);
    pm.updateProperty('n', '12');
    expect(pm.get('n')).to.equal(12);
    pm.updateProperty('s', 42);
    expect(pm.get('s')).to.equal('42');
    pm.updateProperty('o', '{"k":[1,2]}');
    expect(pm.get('o')).to.deep.equal({ k: [1, 2] });
    pm.updateProperty('a', '[1,"ü"]');
    expect(pm.get('a')).to.deep.equal([1, 'ü']);
    pm.updateProperty('a', [3]);
    expect(pm.get('a')).to.deep.equal([3]);
    pm.updateProperty('x', Symbol.for('k'));
    expect(pm.get('x')).to.equal(Symbol.for('k'));
    pm.updateProperty('s', null);
    expect(pm.get('s')).to.equal(null);
    const w = warns();
    try {
      pm.updateProperty('o', '{bad');
      expect(pm.get('o')).to.deep.equal({});
      pm.updateProperty('a', '[bad');
      expect(pm.get('a')).to.deep.equal([]);
      pm.updateProperty('odef', '{bad');
      expect(pm.get('odef')).to.deep.equal({ d: 1 });
      expect(w.out.filter((m) => m.includes('Failed to parse')).length).to.equal(3);
    } finally { w.restore(); }
    expect(pm.getAll()).to.include.keys('b', 'n', 's');
  });

  it('unknown names and failed validation warn and change nothing', () => {
    const pm = new PropertyManager({ v: { type: 'string', default: 'a', validate: (x: any) => x !== 'bad' } });
    const w = warns();
    try {
      expect(pm.updateProperty('nope', 1)).to.equal(null);
      expect(pm.updateProperty('v', 'bad')).to.equal(null);
      expect(pm.get('v')).to.equal('a');
      expect(w.out.some((m) => m.includes('Unknown property: nope'))).to.equal(true);
      expect(w.out.some((m) => m.includes('Invalid value for v'))).to.equal(true);
    } finally { w.restore(); }
    expect(pm.updateProperty('v', 'a')).to.equal(null);
    expect(pm.updateProperty('v', 'b', 'attribute')).to.deep.equal({ name: 'v', oldValue: 'a', newValue: 'b', source: 'attribute' });
  });

  it('object equality: deep JSON compare, null vs object, unserializable values differ', () => {
    const pm = new PropertyManager({ o: { type: 'object' } });
    expect(pm.updateProperty('o', { a: 1 })).to.not.equal(null);
    expect(pm.updateProperty('o', { a: 1 })).to.equal(null);
    expect(pm.updateProperty('o', null)).to.not.equal(null);
    const cyc: any = {};
    cyc.self = cyc;
    expect(pm.updateProperty('o', cyc)).to.not.equal(null);
    expect(pm.updateProperty('o', cyc)).to.not.equal(null); // stringify throws → treated as changed
  });

  it('config queries and coerceBoolean', () => {
    const pm = new PropertyManager({ v: { type: 'string', visual: true, formValue: true, emitChange: true }, q: { type: 'string' } });
    expect(pm.isVisual('v')).to.equal(true);
    expect(pm.isFormValue('v')).to.equal(true);
    expect(pm.shouldEmitChange('v')).to.equal(true);
    expect(pm.isVisual('q') || pm.isFormValue('q') || pm.shouldEmitChange('q')).to.equal(false);
    expect(pm.isVisual('missing')).to.equal(false);
    expect(pm.hasConfig('q')).to.equal(true);
    expect(pm.getConfig('q')).to.deep.equal({ type: 'string' });
    expect(coerceBoolean('False')).to.equal(false);
    expect(coerceBoolean(' 0 ')).to.equal(false);
    expect(coerceBoolean('')).to.equal(true);
    expect(coerceBoolean(0)).to.equal(false);
    expect(coerceBoolean({})).to.equal(true);
  });
});

// ---------------------------------------------------------------- property capture / upgrade
describe('cov-fields property capture and upgrade', () => {
  it('capturePreSetProperties / getCapturedValues / applyPreSetProperties / captureAndApplyProperties', () => {
    const el: any = document.createElement('div');
    el.a = 1; el.b = undefined;
    const cap = capturePreSetProperties(el, ['a', 'b', 'c'], { cleanup: false });
    expect(cap.a).to.deep.equal({ name: 'a', value: 1, hadProperty: true });
    expect(cap.b.hadProperty).to.equal(false);
    expect(cap.c.hadProperty).to.equal(false);
    expect(el.a).to.equal(1); // not cleaned
    expect(getCapturedValues(el, ['a', 'c'])).to.deep.equal({ a: 1 });
    expect(Object.prototype.hasOwnProperty.call(el, 'a')).to.equal(false); // cleaned by default

    el.x = 'X'; el.y = 'Y';
    applyPreSetProperties(el, ['x', 'y', 'z'], { x: '__x' });
    expect(el.__x).to.equal('X');
    expect(el._y).to.equal('Y');
    expect('_z' in el).to.equal(false);

    el.p = 2; el.q = 3;
    captureAndApplyProperties(el, ['p']);
    captureAndApplyProperties(el, ['q'], (name: string, v: number) => `${name}${v * 10}`);
    expect(el._p).to.equal(2);
    expect(el._q).to.equal('q30');
  });

  it('liftProperties early, upgradeProperties later; a throwing setter is reported, the rest still apply', async () => {
    class Plain extends HTMLElement {
      got: any[] = [];
      set a(v: any) { this.got.push(['a', v]); }
      get a() { return undefined; }
      set boom(_v: any) { throw new Error('setter failed'); }
      set c(v: any) { this.got.push(['c', v]); }
    }
    customElements.define('cov-plain-upgrade', Plain);
    const el: any = new Plain();
    Object.defineProperty(el, 'a', { value: 1, writable: true, configurable: true, enumerable: true });
    liftProperties(el);
    Object.defineProperty(el, 'boom', { value: 2, writable: true, configurable: true, enumerable: true });
    Object.defineProperty(el, 'c', { value: undefined, writable: true, configurable: true, enumerable: true });
    const errors: any[] = [];
    const origReport = window.reportError;
    window.reportError = (e: any) => errors.push(String(e?.message));
    try {
      upgradeProperties(el);
    } finally {
      window.reportError = origReport;
    }
    expect(el.got).to.deep.equal([['a', 1]]);
    expect(errors.some((m) => m.includes('setter failed'))).to.equal(true);
    liftProperties(el); // nothing own left: no entry
    upgradeProperties(el);
    expect(el.got.length).to.equal(1);
  });
});

// ---------------------------------------------------------------- number format
describe('cov-fields number-format', () => {
  it('formats number, currency, percent, compact, with locale and precision', () => {
    expect(formatNumber(1234.5, { type: 'number' } as any)).to.equal('1,234.5');
    expect(formatNumber(1234.5, { type: 'number', precision: 2 } as any)).to.equal('1,234.50');
    expect(formatNumber(1234.5, { type: 'currency', currency: 'EUR', locale: 'de-DE' } as any)).to.equal('1.234,50 €');
    expect(formatNumber(0.125, { type: 'percent', precision: 1 } as any)).to.equal('12.5%');
    expect(formatNumber(1500, { type: 'compact' } as any)).to.equal('1.5K');
    expect(formatNumber(5, { type: 'unknown' } as any)).to.equal('5');
    // fr-FR uses U+202F narrow no-break space: normalised to U+00A0
    expect(formatNumber(1234567, { type: 'number', locale: 'fr-FR' } as any)).to.equal('1 234 567');
    // Arabic locale: Arabic-Indic digits
    expect(formatNumber(12, { type: 'number', locale: 'ar-EG' } as any)).to.equal('١٢');
  });

  it('parses user input in either convention', () => {
    const cases: [string, number | null][] = [
      ['', null], ['   ', null], ['-', null], ['abc', null], ['$', null],
      ['42', 42], ['-7', -7], ['1,234.56', 1234.56], ['1.234,56', 1234.56],
      ['1,234,567', 1234567], ['1.234.567', 1234567], ['12,5', 12.5], ['€ 3.50', 3.5],
      ['--', null], ['1-2', 1], ['.', null], [',,', null],
    ];
    for (const [input, out] of cases) expect(parseNumericValue(input), input).to.equal(out);
    expect(parseNumericValue(undefined as any)).to.equal(null);
  });

  it('shouldFormat only for numeric types', () => {
    expect(['number', 'currency', 'percent', 'compact'].every(shouldFormat)).to.equal(true);
    expect(shouldFormat('text')).to.equal(false);
  });
});

// ---------------------------------------------------------------- validity
describe('cov-fields validity helpers', () => {
  it('toLimit, lengthValidity, nativeMessage/nativeValidity', () => {
    expect(toLimit(null)).to.equal(null);
    expect(toLimit(' ')).to.equal(null);
    expect(toLimit('3')).to.equal(3);
    expect(toLimit('-1')).to.equal(null);
    expect(toLimit('1.5')).to.equal(null);
    expect(lengthValidity('ab', { minlength: '3', maxlength: '5' })).to.deep.equal({ tooShort: 'Use at least 3 characters (now 2)' });
    expect(lengthValidity('abcdef', { maxlength: 5, tooLongMessage: 'max {maxlength} ({length}) {nope}' })).to.deep.equal({ tooLong: 'max 5 (6) {nope}' });
    expect(nativeMessage('input', { required: true, pattern: false as any })).to.not.equal('');
    const { validity } = nativeValidity('input', { type: 'number', min: '5' }, '3');
    expect(validity.rangeUnderflow).to.equal(true);
  });

  it('withValidator: no validator, message, empty, non-string, throws', () => {
    const flags = { tooShort: true };
    expect(withValidator(null, 'x', flags, 'm')).to.deep.equal({ flags, message: 'm' });
    expect(withValidator(() => 'bad', 'x', {}, undefined)).to.deep.equal({ flags: { customError: true }, message: 'bad' });
    expect(withValidator(() => '', 'x', {}, undefined).flags).to.deep.equal({});
    expect(withValidator(() => 42 as any, 'x', {}, undefined).flags).to.deep.equal({});
    let seen: any;
    withValidator((_v: any, s: any) => { seen = s; return ''; }, 'x', flags, 'm');
    expect(seen.valid).to.equal(false);
    expect(seen.tooShort).to.equal(true);
    expect(Object.isFrozen(seen)).to.equal(true);
    const err = console.error;
    let logged = false;
    console.error = () => { logged = true; };
    try {
      expect(withValidator(() => { throw new Error('x'); }, 'x', {}, 'm')).to.deep.equal({ flags: {}, message: 'm' });
    } finally { console.error = err; }
    expect(logged).to.equal(true);
  });

  it('asSubmitAttempt returns the inner result and restores the flag', () => {
    expect(asSubmitAttempt(() => 7)).to.equal(7);
    expect(() => asSubmitAttempt(() => { throw new Error('e'); })).to.throw('e');
  });
});

describe('cov-fields ValidityController in real situations', () => {
  it('custom validity combines with own flags; an anchor outside the host is dropped', async () => {
    const el = (await fixture(html`<cov-field></cov-field>`)) as any;
    const outside = document.createElement('input');
    document.body.appendChild(outside);
    el.applyValidity({ tooShort: true }, 'short', outside);
    expect(el.validity.tooShort).to.equal(true);
    expect(el._validity.anchor).to.equal(undefined);
    el.setCustomValidity('custom');
    expect(el.validity.customError).to.equal(true);
    expect(el.validity.tooShort).to.equal(true);
    expect(el.validationMessage).to.equal('custom');
    el.setCustomValidity('');
    el.applyValidity({ tooShort: true }, '');
    expect(el.validationMessage).to.equal('Invalid value');
    outside.remove();
  });

  it('report() on a host without an error line uses the native bubble', async () => {
    const el = (await fixture(html`<cov-labelled></cov-labelled>`)) as any;
    el.applyValidity({ valueMissing: true }, 'Fill me');
    expect(el.reportValidity()).to.equal(false);
    expect(el.hasAttribute('error')).to.equal(false);
    el.applyValidity({});
    expect(el.reportValidity()).to.equal(true);
  });

  it('reveal waits while a pointer (touch) is down and shows the message after release', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-input required name="a"></ty-input></form>`);
    const el = form.querySelector('ty-input') as any;
    await nextFrame();
    document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    el.revealValidity();
    expect(el.hasAttribute('error')).to.equal(false);
    // touch release: delayed; a click arriving first releases right away
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
    document.body.click();
    await aTimeout(10);
    expect(el.getAttribute('error')).to.not.equal(null);
    // mouse release path, nothing pending
    document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse' }));
    document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
  });

  it('a field moved between forms unwraps the old form and wraps the new one; page wrappers survive', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div><form id="f1"></form><form id="f2"></form></div>`);
    const f1 = wrap.querySelector('#f1') as any;
    const f2 = wrap.querySelector('#f2') as any;
    const pageWrapper = function (this: HTMLFormElement) { return HTMLFormElement.prototype.reportValidity.call(this); };
    f1.reportValidity = pageWrapper; // a page-installed own method
    const a = document.createElement('ty-input') as any;
    const b = document.createElement('ty-input') as any;
    f1.append(a, b);
    await nextFrame();
    expect(Object.getOwnPropertyDescriptor(f1, 'requestSubmit')).to.exist;
    // b leaves f1 detached-ly (not via track) — a's move must purge it too
    f2.append(b);
    f2.append(a);
    await nextFrame();
    expect(Object.getOwnPropertyDescriptor(f1, 'requestSubmit')).to.equal(undefined);
    expect(f1.reportValidity).to.equal(pageWrapper);
    expect(Object.getOwnPropertyDescriptor(f2, 'requestSubmit')).to.exist;
    // someone replaced our wrapper on f2: leaving does not clobber theirs
    const theirs = () => true;
    f2.requestSubmit = theirs;
    a.remove(); b.remove();
    expect(f2.requestSubmit).to.equal(theirs);
  });

  it('invalid event outside a submit attempt on a host without an error line is left alone', async () => {
    const el = (await fixture(html`<cov-labelled></cov-labelled>`)) as any;
    el.applyValidity({ valueMissing: true }, 'x');
    const ev = new Event('invalid', { cancelable: true });
    el.dispatchEvent(ev);
    expect(ev.defaultPrevented).to.equal(false);
  });

  it('Enter in a native input of a form counts as a submit attempt (first invalid ty-input focused)', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form @submit=${(e: Event) => e.preventDefault()}>
        <ty-input name="a" required></ty-input>
        <input name="b"><button>Go</button>
      </form>`);
    await nextFrame();
    const native = form.querySelector('input[name=b]') as HTMLInputElement;
    native.focus();
    native.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    form.requestSubmit();
    await nextFrame();
    const el = form.querySelector('ty-input') as any;
    expect(el.getAttribute('error')).to.not.equal(null);
    expect(document.activeElement).to.equal(el);
  });
});
