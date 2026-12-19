import { fixture, html, expect, nextFrame, aTimeout, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../lib/components/textarea.js';
import { DEFAULT_SIZE } from '../lib/types/common.js';

// ty-textarea: user situations not covered by ty-textarea.test.ts —
// property/attribute round-trips, auto-resize, min/max height, error/label
// re-render, change on blur, disabled, reset, unicode.

const ta = (el: any) => el.shadowRoot.querySelector('textarea') as HTMLTextAreaElement;
const mk = async (markup: string) => {
  const host = await fixture<HTMLDivElement>(`<div style="width:300px">${markup}</div>` as any);
  await nextFrame();
  return host.firstElementChild as any;
};
const settle = () => aTimeout(20);

describe('cov-fields ty-textarea — properties and attributes', () => {
  it('setters reflect to attributes and reach the inner textarea', async () => {
    const el = await mk('<ty-textarea></ty-textarea>');
    el.name = 'bio';
    el.placeholder = 'Tell us';
    el.label = 'Bio';
    el.disabled = true;
    el.size = 'lg';
    el.rows = 6;
    el.cols = 20;
    el.resize = 'vertical';
    el.minHeight = '80px';
    el.maxHeight = '200px';
    expect(el.getAttribute('name')).to.equal('bio');
    expect(el.getAttribute('rows')).to.equal('6');
    expect(el.getAttribute('cols')).to.equal('20');
    expect(el.getAttribute('min-height')).to.equal('80px');
    expect(el.getAttribute('max-height')).to.equal('200px');
    expect(el.size).to.equal('lg');
    expect(el.resize).to.equal('vertical');
    expect(el.rows).to.equal('6');
    expect(el.cols).to.equal('20');
    const t = ta(el);
    expect(t.name).to.equal('bio');
    expect(t.placeholder).to.equal('Tell us');
    expect(t.disabled).to.equal(true);
    expect(t.getAttribute('rows')).to.equal('6');
    expect(t.getAttribute('cols')).to.equal('20');
    expect(t.classList.contains('lg')).to.equal(true);
    expect(t.classList.contains('resize-vertical')).to.equal(true);
    expect(t.classList.contains('disabled')).to.equal(true);
    expect(t.style.minHeight).to.equal('80px');
    expect(t.style.maxHeight).to.equal('200px');
    expect(t.getAttribute('aria-label')).to.equal('Bio');
    const lbl = el.shadowRoot.querySelector('label') as HTMLElement;
    expect(lbl.style.display).to.equal('flex');
    expect(lbl.textContent).to.contain('Bio');
    el.label = '';
    expect(lbl.style.display).to.equal('none');
    expect(t.hasAttribute('aria-label')).to.equal(false);
  });

  it('first render from attributes: label, name, cols, heights, error', async () => {
    const el = await mk('<ty-textarea label="Notes" name="n" cols="15" min-height="60px" max-height="120px" error="Too vague" required class="mine"></ty-textarea>');
    const t = ta(el);
    expect(t.getAttribute('cols')).to.equal('15');
    expect(t.getAttribute('rows')).to.equal('3');
    expect(t.style.minHeight).to.equal('60px');
    expect(t.classList.contains('mine')).to.equal(true);
    expect(t.classList.contains('error')).to.equal(true);
    expect(t.classList.contains('required')).to.equal(true);
    expect(el.shadowRoot.querySelector('.error-message').textContent).to.equal('Too vague');
    expect(!!el.shadowRoot.querySelector('label .required-icon')).to.equal(true);
  });

  it('error added, changed and removed after render', async () => {
    const el = await mk('<ty-textarea></ty-textarea>');
    el.error = 'One';
    expect(el.shadowRoot.querySelector('.error-message').textContent).to.equal('One');
    el.error = 'Two';
    expect(el.shadowRoot.querySelectorAll('.error-message').length).to.equal(1);
    expect(el.shadowRoot.querySelector('.error-message').textContent).to.equal('Two');
    el.error = '';
    expect(!!el.shadowRoot.querySelector('.error-message')).to.equal(false);
  });

  it('invalid size / resize fall back with a warning', async () => {
    const warn = console.warn;
    const warnings: string[] = [];
    console.warn = (m: string) => warnings.push(String(m));
    try {
      const el = await mk('<ty-textarea size="giant" resize="diagonal"></ty-textarea>');
      expect(el.size).to.equal(DEFAULT_SIZE);
      expect(el.resize).to.equal('none');
      expect(warnings.some((w) => w.includes("Invalid size 'giant'"))).to.equal(true);
      expect(warnings.some((w) => w.includes("Invalid resize 'diagonal'"))).to.equal(true);
    } finally {
      console.warn = warn;
    }
  });

  it('validate setter: non-function clears it', async () => {
    const el = await mk('<ty-textarea></ty-textarea>');
    el.validate = (v: string) => (v.includes('x') ? 'no x' : '');
    el.value = 'xyz';
    expect(el.validationMessage).to.equal('no x');
    expect(typeof el.validate).to.equal('function');
    el.validate = 'nope';
    expect(el.validate).to.equal(null);
    expect(el.checkValidity()).to.equal(true);
  });

  it('removing rows= falls back to the default 3', async () => {
    const el = await mk('<ty-textarea rows="8"></ty-textarea>');
    el.removeAttribute('rows');
    expect(ta(el).getAttribute('rows')).to.equal('3');
  });

  it('clearing cols / min-height / max-height clears them on the inner textarea', async () => {
    const el = await mk('<ty-textarea cols="20" min-height="80px" max-height="90px"></ty-textarea>');
    el.removeAttribute('cols');
    el.removeAttribute('min-height');
    el.removeAttribute('max-height');
    expect(ta(el).hasAttribute('cols')).to.equal(false);
    expect(ta(el).style.minHeight).to.equal('');
    expect(ta(el).style.maxHeight).to.equal('');
  });

  it('label text is shown as text, not parsed as HTML', async () => {
    const el = await mk('<ty-textarea></ty-textarea>');
    el.setAttribute('label', '<b id="x">Bold</b>');
    expect(!!el.shadowRoot.querySelector('#x')).to.equal(false);
  });
});

describe('cov-fields ty-textarea — values', () => {
  it('unicode, newlines and long text round-trip through property, form value and inner textarea', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-textarea name="t"></ty-textarea></form>`);
    const el = form.querySelector('ty-textarea') as any;
    await nextFrame();
    const v = 'سطر أول\nשורה שנייה\n😀 ' + 'lorem '.repeat(500);
    el.value = v;
    expect(ta(el).value).to.equal(v);
    expect(new FormData(form).get('t')).to.equal(v);
    el.value = null;
    expect(el.value).to.equal('');
    expect(ta(el).value).to.equal('');
  });

  it('change fires on blur only when the value changed since focus', async () => {
    const el = await mk('<ty-textarea value="a"></ty-textarea>');
    const changes: any[] = [];
    el.addEventListener('change', (e: any) => changes.push(e.detail.value));
    ta(el).focus();
    ta(el).blur();
    expect(changes).to.deep.equal([]);
    ta(el).focus();
    await sendKeys({ press: 'End' });
    await sendKeys({ type: 'b' });
    const c = oneEvent(el, 'change');
    ta(el).blur();
    await c;
    expect(changes).to.deep.equal(['ab']);
  });

  it('disabled: not submitted, not validated, required ignored', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-textarea name="t" required disabled value="x"></ty-textarea></form>`);
    await nextFrame();
    expect(new FormData(form).has('t')).to.equal(false);
    expect(form.checkValidity()).to.equal(true);
  });

  it('form.reset() returns to the value attribute', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-textarea name="t" value="orig"></ty-textarea></form>`);
    const el = form.querySelector('ty-textarea') as any;
    await nextFrame();
    ta(el).focus();
    await sendKeys({ press: 'End' });
    await sendKeys({ type: '!!' });
    expect(el.value).to.equal('orig!!');
    form.reset();
    expect(el.value).to.equal('orig');
    expect(ta(el).value).to.equal('orig');
    expect(new FormData(form).get('t')).to.equal('orig');
  });

  it('focus() lands on the inner textarea', async () => {
    const el = await mk('<ty-textarea></ty-textarea>');
    el.focus();
    expect(el.shadowRoot.activeElement).to.equal(ta(el));
  });
});

describe('cov-fields ty-textarea — auto-resize', () => {
  it('grows with content, honours min-height, stops at max-height and scrolls', async () => {
    const el = await mk('<ty-textarea min-height="70px" max-height="120px"></ty-textarea>');
    await settle();
    const t = ta(el);
    expect(t.clientHeight).to.be.at.least(68);
    t.focus();
    await sendKeys({ type: 'a' });
    for (let i = 0; i < 12; i++) await sendKeys({ press: 'Enter' });
    await settle();
    expect(t.getBoundingClientRect().height).to.be.at.most(125);
    expect(t.style.overflowY).to.equal('auto');
    expect(el.hasAttribute('data-custom-scroll')).to.equal(true);
    // delete back down: shrinks, scrollbar goes
    t.select();
    await sendKeys({ press: 'Backspace' });
    await settle();
    expect(t.style.overflowY).to.equal('hidden');
    expect(el.hasAttribute('data-custom-scroll')).to.equal(false);
  });

  it('placeholder sizes the empty field; native scrollbar mode skips the custom one', async () => {
    document.documentElement.setAttribute('data-ty-scrollbar', 'native');
    try {
      const el = await mk('<ty-textarea max-height="60px" placeholder="p"></ty-textarea>');
      el.value = 'line\n'.repeat(20);
      await settle();
      expect(ta(el).style.overflowY).to.equal('auto');
      expect(el.hasAttribute('data-custom-scroll')).to.equal(false);
    } finally {
      document.documentElement.removeAttribute('data-ty-scrollbar');
    }
  });

  it('resizeTextarea is a no-op without elements', async () => {
    const el = await mk('<ty-textarea></ty-textarea>');
    expect(() => el.resizeTextarea(null, null)).to.not.throw();
  });
});
