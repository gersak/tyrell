import { fixture, html, expect, nextFrame, aTimeout } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../lib/components/wizard.js';
import '../lib/components/step.js';
import { textProperties } from '../lib/utils/text.js';

const frames = async (n = 2) => { for (let i = 0; i < n; i++) await nextFrame(); };
const sr = (el: Element) => el.shadowRoot!;
const btn = (el: Element, id: string) => sr(el).querySelector(`[data-step-id='${id}']`) as HTMLButtonElement;

async function wizard(attrs = 'active="a"', steps = '<ty-step id="a">A</ty-step><ty-step id="b">B</ty-step><ty-step id="c">C</ty-step>') {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  host.innerHTML = `<ty-wizard ${attrs} style="width:700px">${steps}</ty-wizard>`;
  await frames(2);
  return host.querySelector('ty-wizard') as HTMLElement;
}

function collect(el: Element) {
  const events: any[] = [];
  el.addEventListener('ty-wizard-step-change', (e) => events.push((e as CustomEvent).detail));
  return events;
}

// The app answers each request, like a real controlled wizard.
function follow(w: Element) {
  w.addEventListener('ty-wizard-step-change', (e) => w.setAttribute('active', (e as CustomEvent).detail.activeId));
}

const press = async (key: string) => sendKeys({ press: key });
const focused = (w: Element) => (sr(w).activeElement as HTMLElement | null)?.getAttribute('data-step-id');

describe('ty-wizard keyboard rail', () => {
  it('ArrowRight/ArrowDown go forward, ArrowLeft/ArrowUp back, wrapping at both ends', async () => {
    const w = await wizard();
    follow(w);
    btn(w, 'a').focus();
    await press('ArrowRight');
    expect(w.getAttribute('active')).to.equal('b');
    expect(focused(w), 'focus follows the active tab across the re-render').to.equal('b');
    await press('ArrowDown');
    expect(w.getAttribute('active')).to.equal('c');
    await press('ArrowRight');
    expect(w.getAttribute('active'), 'wraps to the first').to.equal('a');
    await press('ArrowLeft');
    expect(w.getAttribute('active'), 'wraps to the last').to.equal('c');
    await press('ArrowUp');
    expect(w.getAttribute('active')).to.equal('b');
  });

  it('Home and End jump to the first and last step; pressing them there again requests nothing', async () => {
    const w = await wizard('active="b"');
    follow(w);
    const events = collect(w);
    btn(w, 'b').focus();
    await press('End');
    expect(w.getAttribute('active')).to.equal('c');
    await press('End');
    await press('Home');
    expect(w.getAttribute('active')).to.equal('a');
    await press('Home');
    expect(events.map((e) => e.activeId)).to.deep.equal(['c', 'a']);
  });

  it('in RTL the horizontal arrows are mirrored', async () => {
    const w = await wizard('active="b" dir="rtl"');
    follow(w);
    btn(w, 'b').focus();
    await press('ArrowLeft');
    expect(w.getAttribute('active')).to.equal('c');
    await press('ArrowRight');
    await press('ArrowRight');
    expect(w.getAttribute('active')).to.equal('a');
  });

  it('disabled steps are skipped', async () => {
    const w = await wizard('active="a"', '<ty-step id="a">A</ty-step><ty-step id="b" disabled>B</ty-step><ty-step id="c">C</ty-step>');
    follow(w);
    btn(w, 'a').focus();
    await press('ArrowRight');
    expect(w.getAttribute('active')).to.equal('c');
  });

  it('a lone step has nowhere to go; other keys are ignored', async () => {
    const w = await wizard('active="a"', '<ty-step id="a">A</ty-step>');
    const events = collect(w);
    btn(w, 'a').focus();
    await press('ArrowRight');
    await press('Tab');
    expect(events.length).to.equal(0);
  });

  it('a key on the rail itself, or on a disabled indicator, requests nothing', async () => {
    const w = await wizard('active="a"', '<ty-step id="a">A</ty-step><ty-step id="b" disabled>B</ty-step>');
    const events = collect(w);
    const key = (t: Element) => t.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
    key(sr(w).querySelector('.step-indicators')!);
    key(btn(w, 'b'));
    expect(events.length).to.equal(0);
  });
});

describe('ty-wizard runtime changes', () => {
  it('a re-render while an indicator has focus keeps focus on it', async () => {
    const w = await wizard('active="a"');
    btn(w, 'b').focus();
    w.setAttribute('completed', 'a');
    expect(focused(w)).to.equal('b');
    expect(btn(w, 'a').getAttribute('data-done')).to.equal('true');
  });

  it('a status change on a step updates its indicator', async () => {
    const w = await wizard('active="a"');
    w.querySelector('#b')!.setAttribute('status', 'error');
    await aTimeout(0);
    expect(btn(w, 'b').getAttribute('data-state')).to.equal('error');
    expect(btn(w, 'b').querySelector('.sr-only')!.textContent).to.contain('has an error');
  });

  it('reordering steps reorders the rail and keeps the active step', async () => {
    const w = await wizard('active="b"');
    w.prepend(w.querySelector('#c')!);
    await aTimeout(0);
    const ids = Array.from(sr(w).querySelectorAll('.step-indicator')).map((b) => b.getAttribute('data-step-id'));
    expect(ids).to.deep.equal(['c', 'a', 'b']);
    expect(w.style.getPropertyValue('--ty-wizard-active-index')).to.equal('2');
  });

  it('removing the active step falls back to the first', async () => {
    const w = await wizard('active="c"');
    w.querySelector('#c')!.remove();
    await aTimeout(0);
    expect(btn(w, 'a').getAttribute('aria-selected')).to.equal('true');
    expect(sr(w).querySelector('.compact-count')!.textContent).to.equal('Step 1 of 2');
  });

  it('when the first step has no id there is no current step: a press has no previous and no direction', async () => {
    const w = await wizard('', '<ty-step>X</ty-step><ty-step id="b">B</ty-step>');
    const events = collect(w);
    btn(w, 'b').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(events).to.deep.equal([{ activeId: 'b', activeIndex: 1, previousId: null, previousIndex: null, direction: 'none' }]);
  });

  it('text attributes and properties change the labels at runtime; null restores the default', async () => {
    const w = await wizard('active="a"') as any;
    w.setAttribute('step-count-label', 'Korak {n} / {total}');
    expect(sr(w).querySelector('.compact-count')!.textContent).to.equal('Korak 1 / 3');
    w.stepsLabel = 'Koraci';
    expect(sr(w).querySelector('.step-indicators')!.getAttribute('aria-label')).to.equal('Koraci');
    w.stepsLabel = null;
    expect(w.hasAttribute('steps-label')).to.equal(false);
    expect(w.stepsLabel).to.equal('Steps');
  });
});

describe('textProperties', () => {
  it('leaves a property the class already defines alone', () => {
    class X extends HTMLElement { get stepsLabel() { return 'own'; } }
    textProperties(X, { 'steps-label': 'Steps', 'other-label': 'O' });
    expect(Object.getOwnPropertyDescriptor(X.prototype, 'stepsLabel')!.get!.call({})).to.equal('own');
    expect('otherLabel' in X.prototype).to.equal(true);
  });
});
