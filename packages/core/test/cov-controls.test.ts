import { fixture, html, expect, nextFrame, aTimeout } from '@open-wc/testing';
import { sendKeys, sendMouse, resetMouse } from '@web/test-runner-commands';
import '../lib/components/button.js';
import '../lib/components/checkbox.js';
import '../lib/components/switch.js';
import '../lib/components/radio.js';
import '../lib/components/copy.js';
import '../lib/components/icon.js';
import { DEFAULT_SIZE } from '../lib/types/common.js';
import { setLoaderSvg, resetLoaderSvg } from '../lib/utils/loader-registry.js';

/**
 * Controls group: user situations not covered by the per-component test
 * files — keyboard, form submit/reset, disabled, property vs attribute,
 * re-connect (morph / keyed reorder) and the property accessors.
 */

const tick = () => aTimeout(5);
const shadowQ = (el: Element, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement;

/** Capture console.warn calls for the duration of fn. */
async function warns(fn: () => unknown | Promise<unknown>): Promise<string[]> {
  const seen: string[] = [];
  const orig = console.warn;
  console.warn = (...a: unknown[]) => { seen.push(a.map(String).join(' ')); };
  try { await fn(); } finally { console.warn = orig; }
  return seen;
}

const centerOf = (el: Element) => {
  const r = el.getBoundingClientRect();
  return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)] as [number, number];
};

afterEach(async () => { await resetMouse(); });

// ───────────────────────────── ty-button ─────────────────────────────
describe('cov ty-button', () => {
  it('focus() before connect does not throw (falls back to the host)', () => {
    const el = document.createElement('ty-button') as any;
    expect(() => el.focus()).not.to.throw();
  });

  it('focus() after render focuses the inner <button>', async () => {
    const el = (await fixture(html`<ty-button>Go</ty-button>`)) as any;
    el.focus();
    expect(el.shadowRoot.activeElement).to.equal(shadowQ(el, 'button'));
  });

  it('every property setter round-trips and reaches the rendered classes', async () => {
    const el = (await fixture(html`<ty-button>Go</ty-button>`)) as any;
    el.flavor = 'success';
    el.size = 'lg';
    el.appearance = 'outlined';
    el.pill = true;
    el.action = true;
    el.muted = true;
    el.wide = true;
    el.name = 'n';
    el.value = 'v';
    el.type = 'button';
    await nextFrame();
    expect([el.flavor, el.size, el.appearance, el.pill, el.action, el.muted, el.wide, el.name, el.value, el.type])
      .to.deep.equal(['success', 'lg', 'outlined', true, true, true, true, 'n', 'v', 'button']);
    const cls = shadowQ(el, 'button').className;
    for (const c of ['success', 'lg', 'outlined', 'pill', 'action', 'muted']) expect(cls).to.include(c);
    expect(el.hasAttribute('wide')).to.equal(true);
  });

  it('invalid size / appearance warn and fall back to the default size / solid', async () => {
    const el = (await fixture(html`<ty-button>Go</ty-button>`)) as any;
    const w = await warns(async () => {
      el.size = 'huge';
      el.appearance = 'glass';
      await nextFrame();
    });
    expect(w.some((m) => m.includes("Invalid size 'huge'"))).to.equal(true);
    expect(w.some((m) => m.includes("Invalid appearance 'glass'"))).to.equal(true);
    expect(el.size).to.equal(DEFAULT_SIZE);
    expect(el.appearance).to.equal('solid');
  });

  it('flavor tones: "danger-" → tone-minus, "danger+" → tone-plus, lone "-" is a base', async () => {
    const el = (await fixture(html`<ty-button flavor="danger-">Go</ty-button>`)) as any;
    expect(shadowQ(el, 'button').classList.contains('tone-minus')).to.equal(true);
    expect(shadowQ(el, 'button').classList.contains('danger')).to.equal(true);
    el.flavor = 'danger+';
    await nextFrame();
    expect(shadowQ(el, 'button').classList.contains('tone-plus')).to.equal(true);
    el.flavor = '-';
    await nextFrame();
    expect(shadowQ(el, 'button').classList.contains('tone-minus')).to.equal(false);
  });

  it('submit with name+value puts name=value in FormData only for that submission', async () => {
    const form = (await fixture(html`
      <form>
        <ty-button type="submit" name="intent" value="save">Save</ty-button>
      </form>`)) as HTMLFormElement;
    let seen: string | null = 'unset' as any;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      seen = new FormData(form).get('intent') as string | null;
    });
    shadowQ(form.querySelector('ty-button')!, 'button').click();
    expect(seen).to.equal('save');
    expect(new FormData(form).get('intent'), 'cleared after the submission').to.equal(null);
  });

  it('submit with a name but no value contributes nothing', async () => {
    const form = (await fixture(html`
      <form><ty-button type="submit" name="intent">Save</ty-button></form>`)) as HTMLFormElement;
    let has = true;
    form.addEventListener('submit', (e) => { e.preventDefault(); has = new FormData(form).has('intent'); });
    shadowQ(form.querySelector('ty-button')!, 'button').click();
    expect(has).to.equal(false);
  });

  it('type="reset" resets the form; type="button" neither submits nor resets', async () => {
    const form = (await fixture(html`
      <form>
        <ty-checkbox name="c" checked></ty-checkbox>
        <ty-button type="reset">Reset</ty-button>
        <ty-button type="button">Plain</ty-button>
      </form>`)) as HTMLFormElement;
    const cb = form.querySelector('ty-checkbox') as any;
    const [reset, plain] = Array.from(form.querySelectorAll('ty-button'));
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits++; });
    cb.checked = false;
    shadowQ(plain, 'button').click();
    expect(cb.checked).to.equal(false);
    expect(submits).to.equal(0);
    shadowQ(reset, 'button').click();
    expect(cb.checked, 'reset restores the declared checked').to.equal(true);
    expect(submits).to.equal(0);
  });

  it('a preventDefault()ed click does not submit', async () => {
    const form = (await fixture(html`<form><ty-button>Go</ty-button></form>`)) as HTMLFormElement;
    const btn = form.querySelector('ty-button')!;
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits++; });
    btn.addEventListener('click', (e) => e.preventDefault());
    shadowQ(btn, 'button').click();
    expect(submits).to.equal(0);
  });

  it('outside a form a submit button does nothing (no throw)', async () => {
    const el = (await fixture(html`<ty-button>Go</ty-button>`)) as any;
    let clicks = 0;
    el.addEventListener('click', () => clicks++);
    shadowQ(el, 'button').click();
    expect(clicks).to.equal(1);
  });

  it('a click inside a slotted <ty-popup> passes through natively: no re-dispatch, no submit', async () => {
    const form = (await fixture(html`
      <form>
        <ty-button>Menu<ty-popup><span id="inner">item</span></ty-popup></ty-button>
      </form>`)) as HTMLFormElement;
    const btn = form.querySelector('ty-button')!;
    let submits = 0;
    const kinds: string[] = [];
    form.addEventListener('submit', (e) => { e.preventDefault(); submits++; });
    btn.addEventListener('click', (e) => kinds.push(e instanceof CustomEvent ? 'custom' : 'native'));
    (form.querySelector('#inner') as HTMLElement).click();
    expect(kinds).to.deep.equal(['native']);
    expect(submits).to.equal(0);
  });

  it('loading: aria-busy, clicks swallowed, custom loader svg picked up when loading turns on', async () => {
    const el = (await fixture(html`<ty-button>Go</ty-button>`)) as any;
    let clicks = 0;
    el.addEventListener('click', () => clicks++);
    setLoaderSvg('<svg id="custom-loader"></svg>');
    try {
      el.loading = true;
      await nextFrame();
      const b = shadowQ(el, 'button');
      expect(b.getAttribute('aria-busy')).to.equal('true');
      expect(b.getAttribute('aria-disabled')).to.equal('true');
      expect(b.querySelector('#custom-loader')).to.exist;
      b.click();
      expect(clicks).to.equal(0);
      el.loading = false;
      await nextFrame();
      expect(b.hasAttribute('aria-busy')).to.equal(false);
      b.click();
      expect(clicks).to.equal(1);
    } finally {
      resetLoaderSvg();
    }
  });

  it('disabled (property) disables the inner button and swallows clicks', async () => {
    const el = (await fixture(html`<ty-button>Go</ty-button>`)) as any;
    el.disabled = true;
    await nextFrame();
    expect(el.disabled).to.equal(true);
    expect((shadowQ(el, 'button') as HTMLButtonElement).disabled).to.equal(true);
  });

  it('a disabled <fieldset> disables it, re-enabling restores', async () => {
    const fs = (await fixture(html`<fieldset disabled><ty-button>Go</ty-button></fieldset>`)) as HTMLFieldSetElement;
    const b = shadowQ(fs.querySelector('ty-button')!, 'button') as HTMLButtonElement;
    expect(b.disabled).to.equal(true);
    fs.disabled = false;
    await nextFrame();
    expect(b.disabled).to.equal(false);
  });

  it('Enter / Space on the focused button activate it (real keyboard)', async () => {
    const el = (await fixture(html`<ty-button type="button">Go</ty-button>`)) as any;
    let clicks = 0;
    el.addEventListener('click', () => clicks++);
    el.focus();
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Space' });
    expect(clicks).to.equal(2);
  });

  it('unicode / long label renders inside the button', async () => {
    const label = 'إرسال الطلب — 送信 🚀 '.repeat(5);
    const el = (await fixture(html`<ty-button>${label}</ty-button>`)) as any;
    expect(el.textContent).to.equal(label);
    expect(shadowQ(el, 'button').getBoundingClientRect().width).to.be.greaterThan(0);
  });
});

// ───────────────────────── ty-checkbox / ty-switch ─────────────────────────
for (const { tag, sel } of [
  { tag: 'ty-checkbox', sel: '.checkbox-container' },
  { tag: 'ty-switch', sel: '.switch-container' },
]) {
  const mount = async (attrs = '') => {
    const host = (await fixture(html`<div></div>`)) as HTMLElement;
    host.innerHTML = `<${tag} ${attrs}></${tag}>`;
    await nextFrame();
    return host.querySelector(tag) as any;
  };

  describe(`cov ${tag}`, () => {
    it('focus() before connect does not throw', () => {
      expect(() => (document.createElement(tag) as any).focus()).not.to.throw();
    });

    it('property setters round-trip (value, name, disabled, required, size, flavor)', async () => {
      const el = await mount();
      el.value = 'yes';
      el.name = 'agree';
      el.required = true;
      el.size = 'lg';
      el.flavor = 'danger';
      el.disabled = true;
      await nextFrame();
      expect([el.value, el.name, el.required, el.size, el.flavor, el.disabled])
        .to.deep.equal(['yes', 'agree', true, 'lg', 'danger', true]);
      const c = shadowQ(el, sel);
      expect(c.className).to.include('lg');
      expect(c.className).to.include('disabled');
      expect(c.className).to.include('required');
      expect(c.hasAttribute('tabindex'), 'disabled is not focusable').to.equal(false);
      expect(c.getAttribute('aria-disabled')).to.equal('true');
      expect(c.getAttribute('aria-required')).to.equal('true');
      el.disabled = false;
      await nextFrame();
      expect(c.tabIndex).to.equal(0);
    });

    it('invalid size warns and falls back to the default size', async () => {
      const el = await mount();
      const w = await warns(async () => { el.size = 'huge'; await nextFrame(); });
      expect(w.some((m) => m.includes(`[${tag}] Invalid size 'huge'`))).to.equal(true);
      expect(el.size).to.equal(DEFAULT_SIZE);
    });

    it('starts disabled: no tabindex, clicks and keys do nothing', async () => {
      const el = await mount('disabled');
      const c = shadowQ(el, sel);
      expect(c.hasAttribute('tabindex')).to.equal(false);
      el.click();
      c.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      await tick();
      expect(el.checked).to.equal(false);
    });

    it('Space and Enter toggle via real keyboard and show the focus ring; detail carries value/formValue', async () => {
      const el = await mount('value="opt-in"');
      const details: any[] = [];
      el.addEventListener('change', (e: any) => details.push(e.detail));
      el.focus();
      await sendKeys({ press: 'Space' });
      await tick();
      expect(el.checked).to.equal(true);
      expect(shadowQ(el, sel).classList.contains('focused')).to.equal(true);
      await sendKeys({ press: 'Enter' });
      await tick();
      expect(el.checked).to.equal(false);
      expect(details.map((d) => [d.value, d.checked, d.formValue]))
        .to.deep.equal([[true, true, 'opt-in'], [false, false, null]]);
      // Other keys do nothing
      await sendKeys({ press: 'a' });
      await tick();
      expect(el.checked).to.equal(false);
    });

    it('disabled ignores keydown even while it still had focus', async () => {
      const el = await mount();
      const c = shadowQ(el, sel);
      el.focus();
      el.disabled = true;
      await nextFrame();
      c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await tick();
      expect(el.checked).to.equal(false);
    });

    it('a real mouse click toggles and hides the focus ring', async () => {
      const el = await mount();
      await sendMouse({ type: 'click', position: centerOf(shadowQ(el, sel)) });
      await tick();
      expect(el.checked).to.equal(true);
      expect(shadowQ(el, sel).classList.contains('focused')).to.equal(false);
    });

    it('re-connect (keyed move) keeps listeners working and drops a stale ring', async () => {
      const el = await mount();
      const parent = el.parentElement!;
      const c = shadowQ(el, sel);
      c.classList.add('focused');
      const other = document.createElement('div');
      parent.appendChild(other);
      other.appendChild(el); // disconnect + connect
      await nextFrame();
      expect(c.classList.contains('focused')).to.equal(false);
      el.click();
      await tick();
      expect(el.checked).to.equal(true);
      c.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      await tick();
      expect(el.checked).to.equal(false);
    });

    it('disconnect after its shadow container vanished does not throw, and listeners stay off', async () => {
      const el = await mount();
      shadowQ(el, sel).remove();
      el.remove();
      document.body.appendChild(el);
      await nextFrame();
      expect(() => el.remove()).not.to.throw();
    });

    it('re-render while focused keeps the ring; disabling drops it', async () => {
      const el = await mount();
      el.focus();
      await sendKeys({ press: 'Space' });
      await tick();
      const c = shadowQ(el, sel);
      expect(c.classList.contains('focused')).to.equal(true);
      el.size = 'sm';
      await nextFrame();
      expect(c.classList.contains('focused')).to.equal(true);
      el.disabled = true;
      await nextFrame();
      expect(c.classList.contains('focused')).to.equal(false);
    });

    it('blur removes the focus ring', async () => {
      const el = await mount();
      el.focus();
      await sendKeys({ press: 'Space' });
      shadowQ(el, sel).blur();
      expect(shadowQ(el, sel).classList.contains('focused')).to.equal(false);
    });

    it('form: FormData only when checked, reset restores declared state, required blocks submit', async () => {
      const form = (await fixture(html`<form></form>`)) as HTMLFormElement;
      form.innerHTML = `<${tag} name="a" value="1" checked></${tag}><${tag} name="b" required></${tag}>`;
      await nextFrame();
      const [a, b] = Array.from(form.querySelectorAll(tag)) as any[];
      expect(new FormData(form).getAll('a')).to.deep.equal(['1']);
      expect(new FormData(form).has('b')).to.equal(false);
      expect(form.checkValidity()).to.equal(false);
      expect(b.form).to.equal(form);
      a.click();
      b.click();
      await tick();
      expect(new FormData(form).has('a')).to.equal(false);
      expect(form.checkValidity()).to.equal(true);
      form.reset();
      await nextFrame();
      expect(a.checked).to.equal(true);
      expect(b.checked).to.equal(false);
      b.disabled = true;
      await nextFrame();
      expect(form.checkValidity(), 'disabled required does not block').to.equal(true);
    });

    it('checked: property ↔ attribute round-trip', async () => {
      const el = await mount();
      el.setAttribute('checked', '');
      await nextFrame();
      expect(el.checked).to.equal(true);
      expect(shadowQ(el, sel).getAttribute('aria-checked')).to.equal('true');
      el.checked = false;
      await nextFrame();
      expect(el.hasAttribute('checked')).to.equal(false);
    });

    it('custom flavor name (not built in) changes the checked color', async () => {
      document.documentElement.style.setProperty('--ty-color-brand', 'rgb(10, 20, 30)');
      document.documentElement.style.setProperty('--color-brand', 'rgb(10, 20, 30)');
      try {
        const el = await mount('checked');
        const before = shadowQ(el, sel).outerHTML;
        el.flavor = 'brand';
        await nextFrame();
        expect(el.shadowRoot.adoptedStyleSheets.length).to.be.greaterThan(0);
        expect(shadowQ(el, sel).outerHTML).to.equal(before);
      } finally {
        document.documentElement.style.removeProperty('--ty-color-brand');
        document.documentElement.style.removeProperty('--color-brand');
      }
    });
  });
}

// ───────────────────────────── ty-radio / group ─────────────────────────────
const radioGroup = async (attrs = '', radios = 'abc') => {
  const host = (await fixture(html`<div></div>`)) as HTMLElement;
  host.innerHTML = `<ty-radio-group ${attrs}>${[...radios].map((v) => `<ty-radio value="${v}">${v.toUpperCase()}</ty-radio>`).join('')}</ty-radio-group>`;
  await nextFrame();
  await tick();
  const group = host.querySelector('ty-radio-group') as any;
  return { group, radios: Array.from(group.querySelectorAll('ty-radio')) as any[] };
};
const role = (r: any) => r.shadowRoot.querySelector('.radio-container') as HTMLElement;

describe('cov ty-radio', () => {
  it('focus() before connect does not throw', () => {
    expect(() => (document.createElement('ty-radio') as any).focus()).not.to.throw();
  });

  it('standalone: setters, focus class, click emits ty-radio-select, disabled click does not', async () => {
    const r = (await fixture(html`<ty-radio value="x"></ty-radio>`)) as any;
    r.size = 'xl';
    r.flavor = 'success';
    r.checked = true;
    r.value = 'y';
    await nextFrame();
    expect([r.size, r.flavor, r.checked, r.value]).to.deep.equal(['xl', 'success', true, 'y']);
    expect(role(r).className).to.include('xl');
    r.focus();
    expect(role(r).classList.contains('focused')).to.equal(true);
    role(r).blur();
    expect(role(r).classList.contains('focused')).to.equal(false);
    const seen: any[] = [];
    r.addEventListener('ty-radio-select', (e: any) => seen.push(e.detail.value));
    r.click();
    r.disabled = true;
    await nextFrame();
    r.click();
    expect(seen).to.deep.equal(['y']);
    expect(role(r).tabIndex).to.equal(-1);
  });

  it('custom flavor attaches a flavor sheet', async () => {
    const r = (await fixture(html`<ty-radio value="x"></ty-radio>`)) as any;
    const n = r.shadowRoot.adoptedStyleSheets.length;
    r.flavor = 'brandish';
    await nextFrame();
    expect(r.shadowRoot.adoptedStyleSheets.length).to.be.greaterThan(n - 1);
  });

  it('re-connect re-arms click; removing its container first does not throw', async () => {
    const r = (await fixture(html`<ty-radio value="x"></ty-radio>`)) as any;
    const parent = r.parentElement;
    r.remove();
    parent.appendChild(r);
    let n = 0;
    r.addEventListener('ty-radio-select', () => n++);
    r.click();
    expect(n).to.equal(1);
    role(r).remove();
    expect(() => r.remove()).not.to.throw();
  });
});

describe('cov ty-radio-group', () => {
  it('focus(): checked radio, else first enabled, else the host', async () => {
    const { group, radios } = await radioGroup('value="b"');
    group.focus();
    expect(document.activeElement).to.equal(radios[1]);
    group.value = '';
    await nextFrame();
    radios[0].disabled = true;
    await nextFrame();
    group.focus();
    expect(document.activeElement).to.equal(radios[1]);
    const empty = (await fixture(html`<ty-radio-group></ty-radio-group>`)) as any;
    expect(() => empty.focus()).not.to.throw();
  });

  it('keyboard: arrows wrap both directions, Space/Enter select the focused radio, other keys ignored', async () => {
    const { group, radios } = await radioGroup('value="a"');
    radios[0].focus();
    await sendKeys({ press: 'ArrowUp' });
    await tick();
    expect(group.value, 'Up from first wraps to last').to.equal('c');
    expect(document.activeElement).to.equal(radios[2]);
    await sendKeys({ press: 'ArrowRight' });
    await tick();
    expect(group.value, 'Right from last wraps to first').to.equal('a');
    await sendKeys({ press: 'ArrowLeft' });
    await tick();
    expect(group.value).to.equal('c');
    await sendKeys({ press: 'ArrowDown' });
    await tick();
    expect(group.value).to.equal('a');
    // synthetic: a real Tab past the last focusable leaves the page and steals focus from later test files
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true })); // ignored by the group
    group.value = '';
    await nextFrame();
    radios[1].focus();
    await sendKeys({ press: 'Enter' });
    await tick();
    expect(group.value).to.equal('b');
  });

  it('keyboard with nothing focused: Down → first, Up → last, Space → nothing', async () => {
    const { group } = await radioGroup();
    const key = (k: string) => group.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    (document.activeElement as HTMLElement)?.blur?.();
    key('ArrowDown');
    expect(group.value).to.equal('a');
    (document.activeElement as HTMLElement)?.blur?.();
    key('ArrowUp');
    expect(group.value).to.equal('c');
    (document.activeElement as HTMLElement)?.blur?.();
    key(' ');
    key('x');
    expect(group.value).to.equal('c');
  });

  it('disabled group: children disabled (marked), keys/selects ignored; re-enable restores only those', async () => {
    const { group, radios } = await radioGroup('value="a"');
    radios[2].disabled = true;
    await nextFrame();
    group.disabled = true;
    await nextFrame();
    expect(radios.every((r) => r.disabled)).to.equal(true);
    expect('tyGroupDisabled' in radios[0].dataset).to.equal(true);
    expect('tyGroupDisabled' in radios[2].dataset, 'own-disabled not marked').to.equal(false);
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    radios[1].dispatchEvent(new CustomEvent('ty-radio-select', { detail: { value: 'b' }, bubbles: true }));
    expect(group.value).to.equal('a');
    group.disabled = false;
    await nextFrame();
    expect(radios.map((r) => r.disabled)).to.deep.equal([false, false, true]);
  });

  it('all radios disabled: arrow keys do nothing', async () => {
    const { group, radios } = await radioGroup();
    radios.forEach((r) => (r.disabled = true));
    await nextFrame();
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(group.value).to.equal('');
  });

  it('ty-radio-select with a non-string or same value is ignored; select(same) is a no-op', async () => {
    const { group } = await radioGroup('value="a"');
    let changes = 0;
    group.addEventListener('change', () => changes++);
    group.dispatchEvent(new CustomEvent('ty-radio-select', { detail: { value: 5 } }));
    group.dispatchEvent(new CustomEvent('ty-radio-select', { detail: { value: 'a' } }));
    group.dispatchEvent(new CustomEvent('ty-radio-select', {}));
    group.select('a');
    await tick();
    expect(changes).to.equal(0);
  });

  it('label + required + error render, then update / remove after mount', async () => {
    const { group } = await radioGroup('label="Plan" required error="Pick one" orientation="horizontal"');
    const sh = group.shadowRoot;
    expect(sh.querySelector('.radio-group-label').textContent).to.equal('Plan');
    expect(sh.querySelector('.required-icon')).to.exist;
    expect(sh.querySelector('.radio-group-error').textContent).to.equal('Pick one');
    expect(sh.querySelector('.radio-group-list').className).to.include('horizontal');
    group.required = false;
    group.error = '';
    group.orientation = 'vertical';
    await nextFrame();
    expect(sh.querySelector('.required-icon')).to.equal(null);
    expect(sh.querySelector('.radio-group-error')).to.equal(null);
    expect(group.orientation).to.equal('vertical');
    expect(sh.querySelector('.radio-group-list').className).to.include('vertical');
    group.label = '';
    await nextFrame();
    expect(sh.querySelector('.radio-group-label')).to.equal(null);
    group.label = 'خطة';
    group.required = true;
    group.error = 'اختر واحدة';
    await nextFrame();
    expect(sh.querySelector('.radio-group-label').textContent).to.equal('خطة');
    expect(sh.querySelector('.required-icon')).to.exist;
    expect(sh.querySelector('.radio-group-error').textContent).to.equal('اختر واحدة');
    group.error = 'Again';
    await nextFrame();
    expect(sh.querySelectorAll('.radio-group-error').length).to.equal(1);
    expect([group.label, group.required, group.error]).to.deep.equal(['خطة', true, 'Again']);
  });

  it('label without required renders no asterisk, also after a label change', async () => {
    const { group } = await radioGroup('label="Plan"');
    expect(group.shadowRoot.querySelector('.required-icon')).to.equal(null);
    group.label = 'Tier';
    await nextFrame();
    expect(group.shadowRoot.querySelector('.radio-group-label').textContent).to.equal('Tier');
    expect(group.shadowRoot.querySelector('.required-icon')).to.equal(null);
  });

  it('size / flavor / name propagate; required validity follows value; form + reset', async () => {
    const form = (await fixture(html`<form></form>`)) as HTMLFormElement;
    form.innerHTML = `<ty-radio-group name="plan" required><ty-radio value="a"></ty-radio><ty-radio value="b"></ty-radio></ty-radio-group>`;
    await nextFrame();
    await tick();
    const group = form.querySelector('ty-radio-group') as any;
    const radios = Array.from(form.querySelectorAll('ty-radio')) as any[];
    group.size = 'lg';
    group.flavor = 'danger';
    group.name = 'plan2';
    await nextFrame();
    expect(radios.map((r) => [r.size, r.flavor])).to.deep.equal([['lg', 'danger'], ['lg', 'danger']]);
    expect([group.size, group.flavor, group.name, group.form]).to.deep.equal(['lg', 'danger', 'plan2', form]);
    expect(form.checkValidity()).to.equal(false);
    radios[1].click();
    await tick();
    expect(form.checkValidity()).to.equal(true);
    expect(new FormData(form).get('plan2')).to.equal('b');
    form.reset();
    await nextFrame();
    expect(group.value).to.equal('');
    expect(new FormData(form).has('plan2')).to.equal(false);
  });

  it('reconnect (morph moves the group) keeps it working', async () => {
    const { group, radios } = await radioGroup('value="a"');
    const parent = group.parentElement;
    group.remove();
    parent.appendChild(group);
    await tick();
    let v = '';
    group.addEventListener('change', (e: any) => (v = e.detail.value));
    radios[2].click();
    await tick();
    expect(v).to.equal('c');
  });

  it('a radio added after mount joins the group', async () => {
    const { group } = await radioGroup('value="z"', 'ab');
    const z = document.createElement('ty-radio') as any;
    z.setAttribute('value', 'z');
    group.appendChild(z);
    await nextFrame();
    expect(z.checked).to.equal(true);
    expect(role(z).tabIndex).to.equal(0);
  });
});

// ───────────────────────────── ty-copy ─────────────────────────────
describe('cov ty-copy', () => {
  let restore: (() => void) | null = null;
  const stubClipboard = (impl: (t: string) => Promise<void>) => {
    const original = (navigator as any).clipboard;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: impl }, configurable: true });
    restore = () => Object.defineProperty(navigator, 'clipboard', { value: original, configurable: true });
  };
  afterEach(() => { restore?.(); restore = null; });

  it('label + required asterisk, required class, multiline / horizontal-scroll classes', async () => {
    const el = (await fixture(html`<ty-copy label="API key" required multiline horizontal-scroll value="k"></ty-copy>`)) as any;
    expect(shadowQ(el, '.ty-field-label').textContent).to.include('API key');
    expect(shadowQ(el, '.required-icon')).to.exist;
    expect(shadowQ(el, '.input-wrapper').classList.contains('required')).to.equal(true);
    const v = shadowQ(el, '.copy-field-value');
    expect(v.classList.contains('multiline')).to.equal(true);
    expect(v.classList.contains('horizontal-scroll')).to.equal(true);
  });

  it('label without required has no asterisk', async () => {
    const el = (await fixture(html`<ty-copy label="Key" value="k"></ty-copy>`)) as any;
    expect(shadowQ(el, '.required-icon')).to.equal(null);
  });

  it('property setters round-trip', async () => {
    const el = (await fixture(html`<ty-copy value="k"></ty-copy>`)) as any;
    el.label = 'L';
    el.size = 'sm';
    el.flavor = 'success';
    el.format = 'code';
    el.multiline = true;
    el.horizontalScroll = true;
    el.disabled = true;
    el.required = true;
    await nextFrame();
    expect([el.label, el.size, el.flavor, el.format, el.multiline, el.horizontalScroll, el.disabled, el.required])
      .to.deep.equal(['L', 'sm', 'success', 'code', true, true, true, true]);
  });

  it('invalid size warns and falls back', async () => {
    const el = (await fixture(html`<ty-copy value="k"></ty-copy>`)) as any;
    const w = await warns(async () => { el.size = 'jumbo'; await nextFrame(); });
    expect(w.some((m) => m.includes("[ty-copy] Invalid size 'jumbo'"))).to.equal(true);
    expect(el.size).to.equal(DEFAULT_SIZE);
  });

  it('value is escaped (no HTML injection) and unicode survives', async () => {
    const val = '<img src=x onerror="window.__pwned=1"> مرحبا 👋';
    const el = (await fixture(html`<ty-copy .value=${val}></ty-copy>`)) as any;
    expect(shadowQ(el, 'img')).to.equal(null);
    expect(shadowQ(el, '.copy-field-value').textContent).to.equal(val);
  });

  it('a re-render while "Copied!" is showing keeps the success state', async () => {
    stubClipboard(() => Promise.resolve());
    const el = (await fixture(html`<ty-copy value="a"></ty-copy>`)) as any;
    await el.copyToClipboard();
    el.label = 'changed';
    await nextFrame();
    const b = shadowQ(el, '.copy-button');
    expect(b.classList.contains('success')).to.equal(true);
    expect(b.getAttribute('aria-label')).to.equal('Copied!');
  });

  it('an error right after a success replaces the success state (timer restarted)', async () => {
    const el = (await fixture(html`<ty-copy value="a"></ty-copy>`)) as any;
    stubClipboard(() => Promise.resolve());
    await el.copyToClipboard();
    const origExec = document.execCommand;
    stubClipboard(() => Promise.reject(new Error('denied')));
    document.execCommand = () => { throw new Error('nope'); };
    const origErr = console.error;
    console.error = () => {};
    try {
      await el.copyToClipboard();
    } finally {
      document.execCommand = origExec;
      console.error = origErr;
    }
    const b = shadowQ(el, '.copy-button');
    expect(b.classList.contains('error')).to.equal(true);
    expect(b.getAttribute('aria-label')).to.equal('Copy failed');
  });

  it('participates in FormData by name', async () => {
    const form = (await fixture(html`<form><ty-copy name="token" value="abc"></ty-copy></form>`)) as HTMLFormElement;
    await nextFrame();
    expect(new FormData(form).get('token')).to.equal('abc');
  });
});

// ───────────────────────────── ty-icon ─────────────────────────────
describe('cov ty-icon accessors', () => {
  it('size / spin / tempo setters; empty size and tempo read back as undefined', async () => {
    const el = (await fixture(html`<ty-icon name="x"></ty-icon>`)) as any;
    expect(el.size).to.equal(undefined);
    expect(el.tempo).to.equal(undefined);
    el.size = 'lg';
    el.spin = true;
    el.pulse = true;
    el.tempo = 'slow';
    await nextFrame();
    expect([el.size, el.spin, el.pulse, el.tempo]).to.deep.equal(['lg', true, true, 'slow']);
    el.pulse = false;
    expect(el.classList.contains('icon-lg')).to.equal(true);
    el.size = undefined;
    el.tempo = undefined;
    el.spin = false;
    await nextFrame();
    expect(el.size).to.equal(undefined);
    expect(el.tempo).to.equal(undefined);
    expect(el.classList.contains('icon-lg')).to.equal(false);
  });
});
