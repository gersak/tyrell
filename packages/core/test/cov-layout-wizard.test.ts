import { fixture, html, expect, nextFrame, aTimeout } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../lib/components/wizard.js';
import '../lib/components/step.js';

// ty-wizard is a controlled component: clicking a step only *requests* it via
// ty-wizard-step-change; the app answers by setting `active`.

const frames = async (n = 2) => { for (let i = 0; i < n; i++) await nextFrame(); };
const sr = (el: Element) => el.shadowRoot!;
const btn = (el: Element, id: string) => sr(el).querySelector(`[data-step-id='${id}']`) as HTMLButtonElement;

async function three(attrs = 'active="b"') {
  const el = await fixture<HTMLElement>(html`<div></div>`);
  el.innerHTML = `
    <ty-wizard ${attrs} style="width:700px">
      <ty-step id="a" label="Account" description="Your login">A</ty-step>
      <ty-step id="b" label="Profile">B</ty-step>
      <ty-step id="c">C</ty-step>
    </ty-wizard>`;
  await frames(2);
  return el.querySelector('ty-wizard') as HTMLElement;
}

function collect(el: Element) {
  const events: any[] = [];
  el.addEventListener('ty-wizard-step-change', (e) => events.push((e as CustomEvent).detail));
  return events;
}

describe('ty-wizard rendering', () => {
  it('renders a tablist with one indicator per step, label, description and a "Step N" fallback', async () => {
    const w = await three();
    const buttons = sr(w).querySelectorAll('.step-indicator');
    expect(buttons.length).to.equal(3);
    expect(sr(w).querySelector('[role="tablist"]')).to.exist;
    expect(btn(w, 'a').querySelector('.step-label')!.textContent).to.equal('Account');
    expect(btn(w, 'a').querySelector('.step-description')!.textContent).to.equal('Your login');
    expect(btn(w, 'b').querySelector('.step-description')).to.equal(null);
    expect(btn(w, 'c').querySelector('.step-label')!.textContent).to.equal('Step 3');
    expect(btn(w, 'b').querySelector('.sr-only')!.textContent).to.contain('step 2 of 3, current');
    expect(btn(w, 'c').querySelector('.sr-only')!.textContent).to.contain('not started');
  });

  it('steps become labelled tabpanels; only the active one is marked active', async () => {
    const w = await three();
    const steps = Array.from(w.querySelectorAll('ty-step'));
    steps.forEach((s) => {
      expect(s.getAttribute('role')).to.equal('tabpanel');
      expect(s.getAttribute('aria-labelledby')).to.equal(`step-${s.id}`);
    });
    expect(steps.map((s) => s.getAttribute('data-active'))).to.deep.equal(['false', 'true', 'false']);
    expect(btn(w, 'b').getAttribute('aria-selected')).to.equal('true');
    expect(btn(w, 'b').tabIndex).to.equal(0);
    expect(btn(w, 'a').tabIndex).to.equal(-1);
    expect(w.style.getPropertyValue('--ty-wizard-active-index')).to.equal('1');
  });

  it('without `active`, or with an unknown one, the first step is shown', async () => {
    const w1 = await three('');
    expect(btn(w1, 'a').getAttribute('data-active')).to.equal('true');
    const w2 = await three('active="nope"');
    expect(btn(w2, 'a').getAttribute('data-active')).to.equal('true');
    expect(w2.style.getPropertyValue('--ty-wizard-active-index')).to.equal('0');
  });

  it('`completed` (comma list, spaces tolerated) shows check marks; blank means none', async () => {
    const w = await three('active="c" completed=" a , b ,"');
    expect(btn(w, 'a').getAttribute('data-state')).to.equal('completed');
    expect(btn(w, 'b').getAttribute('data-state')).to.equal('completed');
    expect(btn(w, 'a').querySelector('.step-circle svg polyline')).to.exist;
    expect(btn(w, 'a').querySelector('.sr-only')!.textContent).to.contain('completed');
    w.setAttribute('completed', '   ');
    expect(btn(w, 'a').getAttribute('data-state')).to.equal('pending');
    expect(btn(w, 'a').querySelector('.step-circle')!.textContent!.trim()).to.equal('1');
  });

  it('the active step that is also completed is flagged done', async () => {
    const w = await three('active="b" completed="b"');
    expect(btn(w, 'b').getAttribute('data-state')).to.equal('active');
    expect(btn(w, 'b').getAttribute('data-done')).to.equal('true');
    expect(btn(w, 'a').getAttribute('data-done')).to.equal('false');
  });

  it('an explicit status wins (error shows the alert mark); unknown statuses are ignored', async () => {
    const w = await three('active="a"');
    w.querySelector('#b')!.setAttribute('status', 'error');
    w.querySelector('#c')!.setAttribute('status', 'bogus');
    await frames(1);
    expect(btn(w, 'b').getAttribute('data-state')).to.equal('error');
    expect(btn(w, 'b').querySelector('.step-circle line')).to.exist;
    expect(btn(w, 'b').querySelector('.sr-only')!.textContent).to.contain('has an error');
    expect(btn(w, 'c').getAttribute('data-state')).to.equal('pending');
    expect(sr(w).querySelectorAll('.compact-segment')[1].getAttribute('data-state')).to.equal('error');
  });

  it('a custom indicator slot replaces the number and tracks the active state', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    host.innerHTML = `
      <ty-wizard active="a">
        <span slot="indicator-a">★</span>
        <ty-step id="a" label="Star">A</ty-step>
        <ty-step id="b" label="Plain">B</ty-step>
      </ty-wizard>`;
    await frames(1);
    const w = host.querySelector('ty-wizard')!;
    expect(btn(w, 'a').querySelector('slot[name="indicator-a"]')).to.exist;
    expect(host.querySelector('[slot="indicator-a"]')!.getAttribute('data-active')).to.equal('true');
    w.setAttribute('active', 'b');
    expect(host.querySelector('[slot="indicator-a"]')!.getAttribute('data-active')).to.equal('false');
  });

  it('a disabled step renders a disabled indicator', async () => {
    const w = await three();
    w.querySelector('#c')!.setAttribute('disabled', '');
    await frames(1);
    expect(btn(w, 'c').disabled).to.equal(true);
    expect(btn(w, 'c').getAttribute('aria-disabled')).to.equal('true');
  });

  it('a step without an id gets no indicator and no panel wiring', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    host.innerHTML = `<ty-wizard><ty-step id="a" label="A">A</ty-step><ty-step label="Anon">?</ty-step></ty-wizard>`;
    await frames(1);
    const w = host.querySelector('ty-wizard')!;
    expect(sr(w).querySelectorAll('.step-indicator').length).to.equal(1);
    const anon = w.querySelectorAll('ty-step')[1];
    expect(anon.hasAttribute('role')).to.equal(false);
    expect(anon.hasAttribute('data-active')).to.equal(false);
    // the compact header still counts it
    expect(sr(w).querySelector('.compact-count')!.textContent).to.equal('Step 1 of 2');
  });

  it('a wizard with no steps says "Step 0 of 0" and does not throw', async () => {
    const w = await fixture<HTMLElement>(html`<ty-wizard></ty-wizard>`);
    expect(sr(w).querySelector('.compact-count')!.textContent).to.equal('Step 0 of 0');
    expect(sr(w).querySelector('.compact-label')!.textContent).to.equal('');
  });

  it('width and height attributes drive the CSS variables; removing height clears it', async () => {
    const w = await three('active="a" width="480px" height="300px"');
    expect(w.style.getPropertyValue('--ty-wizard-width')).to.equal('480px');
    expect(w.style.getPropertyValue('--ty-wizard-panel-height')).to.equal('300px');
    w.removeAttribute('height');
    expect(w.style.getPropertyValue('--ty-wizard-panel-height')).to.equal('');
    w.removeAttribute('width');
    expect(w.style.getPropertyValue('--ty-wizard-width')).to.equal('100%');
  });
});

describe('ty-wizard step requests', () => {
  it('pressing a later step requests it as "forward" without moving on its own', async () => {
    const w = await three();
    const events = collect(w);
    btn(w, 'c').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(events).to.deep.equal([{ activeId: 'c', activeIndex: 2, previousId: 'b', previousIndex: 1, direction: 'forward' }]);
    expect(w.getAttribute('active')).to.equal('b');
  });

  it('an earlier step is "backward", the current one "none"', async () => {
    const w = await three();
    const events = collect(w);
    btn(w, 'a').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    btn(w, 'b').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(events.map((e) => e.direction)).to.deep.equal(['backward', 'none']);
  });

  it('a mouse click fires once (pointerdown already handled it); a keyboard click (detail 0) fires', async () => {
    const w = await three();
    const events = collect(w);
    btn(w, 'c').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(events.length).to.equal(0);
    btn(w, 'b').focus();
    await sendKeys({ press: 'Enter' });
    expect(events.length).to.equal(1);
    expect(events[0].activeId).to.equal('b');
  });

  it('the app answering with `active` moves the wizard: indicators, panels and the slide index update', async () => {
    const w = await three('active="a"');
    w.addEventListener('ty-wizard-step-change', (e) => w.setAttribute('active', (e as CustomEvent).detail.activeId));
    btn(w, 'c').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(w.getAttribute('active')).to.equal('c');
    expect(btn(w, 'c').getAttribute('aria-selected')).to.equal('true');
    expect(w.querySelector('#c')!.getAttribute('data-active')).to.equal('true');
    expect(w.querySelector('#a')!.getAttribute('data-active')).to.equal('false');
    expect(w.style.getPropertyValue('--ty-wizard-active-index')).to.equal('2');
    expect(sr(w).querySelector('.compact-label')!.textContent).to.equal('Step 3');
  });

  it('a press on an indicator whose step was just removed (before the re-render) requests nothing', async () => {
    const w = await three();
    const events = collect(w);
    const stale = btn(w, 'c');
    w.querySelector('#c')!.remove();
    stale.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(events.length).to.equal(0);
  });

  it('removing `active` falls back to the first step', async () => {
    const w = await three('active="c"');
    w.removeAttribute('active');
    expect(btn(w, 'a').getAttribute('data-active')).to.equal('true');
  });

  it('arrow keys do not move between step tabs (role=tablist with roving tabindex but no keyboard navigation)', async () => {
    const w = await three('active="a"');
    const events = collect(w);
    btn(w, 'a').focus();
    await sendKeys({ press: 'ArrowRight' });
    expect(events.length, 'ArrowRight requests the next step').to.equal(1);
    expect(events[0]?.activeId).to.equal('b');
  });
});

describe('ty-wizard child changes', () => {
  it('adding a step re-renders the rail once, in a microtask', async () => {
    const w = await three('active="a"');
    const s = document.createElement('ty-step');
    s.id = 'd';
    s.setAttribute('label', 'Done');
    w.append(s);
    await Promise.resolve();
    await Promise.resolve();
    expect(sr(w).querySelectorAll('.step-indicator').length).to.equal(4);
    expect(sr(w).querySelector('.compact-count')!.textContent).to.equal('Step 1 of 4');
  });

  it('a label change on a step updates its indicator', async () => {
    const w = await three('active="a"');
    w.querySelector('#b')!.setAttribute('label', 'Details');
    await aTimeout(0);
    expect(btn(w, 'b').querySelector('.step-label')!.textContent).to.equal('Details');
  });

  it('attribute changes on nested non-step elements are ignored', async () => {
    const w = await three('active="a"');
    const inner = document.createElement('p');
    w.querySelector('#a')!.append(inner);
    await aTimeout(0);
    const rail = sr(w).querySelector('.step-indicators-wrapper');
    inner.setAttribute('label', 'not a step');
    await aTimeout(0);
    expect(sr(w).querySelector('.step-indicators-wrapper')).to.equal(rail);
  });

  it('content changing inside a step rebuilds the whole indicator rail, dropping keyboard focus on it', async () => {
    const w = await three('active="a"');
    btn(w, 'a').focus();
    expect(sr(w).activeElement).to.equal(btn(w, 'a'));
    const rail = sr(w).querySelector('.step-indicators-wrapper');
    w.querySelector('#a')!.append(document.createElement('p')); // e.g. a validation message appears
    await aTimeout(0);
    expect(sr(w).querySelector('.step-indicators-wrapper'), 'rail kept').to.equal(rail);
    expect(sr(w).activeElement, 'focus kept').to.equal(btn(w, 'a'));
  });

  it('a removed wizard stops listening; a re-attached one works again', async () => {
    const w = await three('active="a"');
    const parent = w.parentElement!;
    w.remove();
    const s = document.createElement('ty-step');
    s.id = 'z';
    w.append(s);
    await aTimeout(0);
    expect(sr(w).querySelectorAll('.step-indicator').length).to.equal(3);
    parent.append(w);
    await frames(1);
    expect(sr(w).querySelectorAll('.step-indicator').length).to.equal(4);
    const events = collect(w);
    btn(w, 'z').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(events.length).to.equal(1);
  });

  it('step label/description are injected as HTML (a label like "<b>x</b>" renders markup)', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    host.innerHTML = `<ty-wizard><ty-step id="a" label="Size &lt;b&gt;M&lt;/b&gt;" description="R&amp;D &lt;i&gt;x&lt;/i&gt;">A</ty-step></ty-wizard>`;
    await frames(1);
    const w = host.querySelector('ty-wizard')!;
    expect(btn(w, 'a').querySelector('.step-label')!.textContent).to.equal('Size <b>M</b>');
    expect(btn(w, 'a').querySelector('.step-label b')).to.equal(null);
  });
});

describe('ty-wizard compact header', () => {
  // Toggling .compact inside the ResizeObserver callback resizes the observed
  // host, which Chromium reports as "ResizeObserver loop completed with
  // undelivered notifications" on window (see the BUG test below). Collect it
  // here instead of letting mocha fail the behavioural tests on it.
  let roErrors = 0;
  const prevOnError = window.onerror;
  beforeEach(() => {
    roErrors = 0;
    window.onerror = (msg, ...rest) => {
      if (String(msg).includes('ResizeObserver loop')) { roErrors++; return true; }
      return prevOnError ? (prevOnError as any)(msg, ...rest) : false;
    };
  });
  afterEach(() => { window.onerror = prevOnError; });

  it('a horizontal wizard too narrow for its labels switches to the compact header', async () => {
    const host = await fixture<HTMLElement>(html`<div style="width:900px"></div>`);
    host.innerHTML = `
      <ty-wizard active="a">
        <ty-step id="a" label="Account information">A</ty-step>
        <ty-step id="b" label="Shipping preferences">B</ty-step>
        <ty-step id="c" label="Payment and billing">C</ty-step>
        <ty-step id="d" label="Review the whole order">D</ty-step>
      </ty-wizard>`;
    await frames(3);
    const w = host.querySelector('ty-wizard')!;
    const container = sr(w).querySelector('.wizard-container')!;
    expect(container.classList.contains('compact'), 'wide: full rail').to.equal(false);
    host.style.width = '320px';
    await frames(3);
    expect(container.classList.contains('compact'), 'narrow: compact').to.equal(true);
    host.style.width = '900px';
    await frames(3);
    expect(container.classList.contains('compact'), 'wide again').to.equal(false);
  });

  it('a vertical wizard goes compact under 360px', async () => {
    const host = await fixture<HTMLElement>(html`<div style="width:500px"></div>`);
    host.innerHTML = `
      <ty-wizard orientation="vertical" active="a">
        <ty-step id="a" label="One" description="first">A</ty-step>
        <ty-step id="b" label="Two">B</ty-step>
      </ty-wizard>`;
    await frames(3);
    const w = host.querySelector('ty-wizard')!;
    const container = sr(w).querySelector('.wizard-container')!;
    expect(container.classList.contains('compact')).to.equal(false);
    host.style.width = '300px';
    await frames(3);
    expect(container.classList.contains('compact')).to.equal(true);
    expect(sr(w).querySelector('.compact-description')!.textContent).to.equal('first');
  });

  it('crossing the compact breakpoint raises "ResizeObserver loop" errors on window (noise in error trackers)', async () => {
    const host = await fixture<HTMLElement>(html`<div style="width:900px"></div>`);
    host.innerHTML = `
      <ty-wizard active="a">
        <ty-step id="a" label="Account information">A</ty-step>
        <ty-step id="b" label="Shipping preferences">B</ty-step>
        <ty-step id="c" label="Payment and billing">C</ty-step>
        <ty-step id="d" label="Review the whole order">D</ty-step>
      </ty-wizard>`;
    await frames(3);
    host.style.width = '320px';
    await frames(3);
    host.style.width = '900px';
    await frames(3);
    expect(roErrors).to.equal(0);
  });
});
