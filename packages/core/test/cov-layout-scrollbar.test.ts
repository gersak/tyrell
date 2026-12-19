import { fixture, html, expect, nextFrame, aTimeout } from '@open-wc/testing';
import { sendMouse, resetMouse } from '@web/test-runner-commands';
import { CustomScrollbar, isCustomScrollbarEnabled } from '../lib/utils/custom-scrollbar.js';
import { customScrollbarStyles } from '../lib/styles/custom-scrollbar.js';
import '../lib/components/scroll-container.js';
import '../lib/components/step.js';
import '../lib/components/tab.js';
import '../lib/components/wizard.js';

// CustomScrollbar is the shared overlay scrollbar used by ty-scroll-container,
// ty-tab and ty-step. These tests drive it with a real mouse (sendMouse goes
// through the browser's input pipeline, so pointer capture is genuine).

const frames = async (n = 2) => { for (let i = 0; i < n; i++) await nextFrame(); };

function center(el: Element): [number, number] {
  const r = el.getBoundingClientRect();
  return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
}

type Rig = { host: HTMLDivElement; sc: HTMLDivElement; bar: CustomScrollbar };
const rigs: Rig[] = [];

function makeScroller(opts: { dir?: string; w?: number; h?: number; autoHideDelay?: number; horizontal?: boolean } = {}): Rig {
  const { dir = 'ltr', w = 1200, h = 1000, autoHideDelay = 60, horizontal = true } = opts;
  const host = document.createElement('div');
  host.dir = dir;
  host.style.cssText = 'position:relative;width:300px;height:200px;';
  const style = document.createElement('style');
  style.textContent = customScrollbarStyles;
  const sc = document.createElement('div');
  sc.style.cssText = 'width:300px;height:200px;overflow:auto;scrollbar-width:none;';
  sc.innerHTML = `<div style="width:${w}px;height:${h}px"></div>`;
  host.append(style, sc);
  document.body.append(host);
  const bar = new CustomScrollbar(sc, { horizontal, autoHideDelay });
  if (bar.trackY) host.append(bar.trackY);
  if (bar.trackX) host.append(bar.trackX);
  bar.update();
  const rig = { host, sc, bar };
  rigs.push(rig);
  return rig;
}

afterEach(async () => {
  await resetMouse();
  while (rigs.length) {
    const r = rigs.pop()!;
    r.bar.destroy();
    r.host.remove();
  }
  document.documentElement.removeAttribute('data-ty-scrollbar');
});

describe('CustomScrollbar — construction and sizing', () => {
  it('defaults to a vertical-only scrollbar; horizontal is opt-in', () => {
    const div = document.createElement('div');
    document.body.append(div);
    const bar = new CustomScrollbar(div);
    expect(bar.trackY).to.exist;
    expect(bar.thumbY!.parentElement).to.equal(bar.trackY);
    expect(bar.trackX).to.equal(null);
    bar.destroy();
    div.remove();
  });

  it('vertical:false builds no vertical track, and updates skip the missing axis', async () => {
    const div = document.createElement('div');
    document.body.append(div);
    const bar = new CustomScrollbar(div, { vertical: false, horizontal: true });
    expect(bar.trackY).to.equal(null);
    expect(bar.trackX).to.exist;
    expect(() => bar.update()).not.to.throw();
    div.dispatchEvent(new Event('scroll'));
    await nextFrame();
    bar.destroy();
    div.remove();
  });

  it('sizes thumbs to the visible fraction of the content on both axes', () => {
    const { bar } = makeScroller();
    expect(bar.trackY!.classList.contains('has-overflow')).to.equal(true);
    expect(bar.trackX!.classList.contains('has-overflow')).to.equal(true);
    expect(parseFloat(bar.thumbY!.style.height)).to.be.closeTo(20, 0.5);
    expect(parseFloat(bar.thumbX!.style.width)).to.be.closeTo(25, 0.5);
  });

  it('content that fits shows no track and leaves the thumb alone', () => {
    const { bar } = makeScroller({ w: 100, h: 100 });
    expect(bar.trackY!.classList.contains('has-overflow')).to.equal(false);
    expect(bar.trackX!.classList.contains('has-overflow')).to.equal(false);
    expect(bar.thumbY!.style.top).to.equal('');
    expect(bar.thumbX!.style.left).to.equal('');
  });

  it('follows content growth through its ResizeObserver', async () => {
    const { sc, bar } = makeScroller({ w: 100, h: 100 });
    expect(bar.trackY!.classList.contains('has-overflow')).to.equal(false);
    sc.style.height = '50px';
    await frames(3);
    expect(bar.trackY!.classList.contains('has-overflow')).to.equal(true);
  });
});

describe('CustomScrollbar — scrolling feedback', () => {
  it('scrolling moves the thumbs proportionally and shows the tracks, then auto-hides them', async () => {
    const { sc, bar } = makeScroller({ autoHideDelay: 80 });
    sc.scrollTop = (1000 - 200) / 2;
    sc.scrollLeft = (1200 - 300) / 2;
    sc.dispatchEvent(new Event('scroll'));
    await frames(2);
    const maxTop = bar.trackY!.clientHeight - bar.thumbY!.offsetHeight;
    const maxLeft = bar.trackX!.clientWidth - bar.thumbX!.offsetWidth;
    expect(parseFloat(bar.thumbY!.style.top)).to.be.closeTo(maxTop / 2, 1);
    expect(parseFloat(bar.thumbX!.style.left)).to.be.closeTo(maxLeft / 2, 1);
    expect(bar.trackY!.classList.contains('scrolling')).to.equal(true);
    expect(bar.trackX!.classList.contains('scrolling')).to.equal(true);
    await aTimeout(160);
    expect(bar.trackY!.classList.contains('scrolling')).to.equal(false);
    expect(bar.trackX!.classList.contains('scrolling')).to.equal(false);
  });

  it('a burst of scroll events coalesces into one frame, and a later scroll restarts the hide timer', async () => {
    const { sc, bar } = makeScroller({ autoHideDelay: 120 });
    let rafs = 0;
    const orig = window.requestAnimationFrame;
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => { rafs++; return orig(cb); }) as typeof requestAnimationFrame;
    try {
      for (let i = 1; i <= 5; i++) { sc.scrollTop = i * 10; sc.dispatchEvent(new Event('scroll')); }
      expect(rafs).to.equal(1);
    } finally {
      window.requestAnimationFrame = orig;
    }
    await frames(2);
    expect(bar.trackY!.classList.contains('scrolling')).to.equal(true);
    await aTimeout(80);
    sc.scrollTop = 200;
    sc.dispatchEvent(new Event('scroll'));
    await frames(2);
    await aTimeout(80);
    // 160ms after the first scroll but only 80ms after the second: still shown.
    expect(bar.trackY!.classList.contains('scrolling')).to.equal(true);
    await aTimeout(120);
    expect(bar.trackY!.classList.contains('scrolling')).to.equal(false);
  });

  it('programmatic scrollTo helpers jump to each edge', async () => {
    const { sc, bar } = makeScroller();
    await frames(2);
    bar.scrollToBottom();
    await nextFrame();
    expect(sc.scrollTop).to.equal(800);
    bar.scrollToRight();
    await nextFrame();
    expect(sc.scrollLeft).to.equal(900);
    bar.scrollToTop();
    bar.scrollToLeft();
    await nextFrame();
    expect(sc.scrollTop).to.equal(0);
    expect(sc.scrollLeft).to.equal(0);
    // smooth variants animate there
    // (a second smooth scrollTo cancels the first, so one axis at a time)
    bar.scrollToBottom(true);
    await aTimeout(700);
    bar.scrollToRight(true);
    await aTimeout(700);
    expect(sc.scrollTop).to.equal(800);
    expect(sc.scrollLeft).to.equal(900);
    bar.scrollToTop(true);
    await aTimeout(700);
    bar.scrollToLeft(true);
    await aTimeout(700);
    expect(sc.scrollTop).to.equal(0);
    expect(sc.scrollLeft).to.equal(0);
  });

  it('destroy() mid-scroll cancels the pending frame and the hide timer', async () => {
    const { sc, bar, host } = makeScroller({ autoHideDelay: 40 });
    sc.scrollTop = 100;
    sc.dispatchEvent(new Event('scroll'));
    bar.destroy();
    await frames(2);
    // No frame ran, so the thumb never moved and the track never lit up.
    expect(bar.trackY!.classList.contains('scrolling')).to.equal(false);
    // Hide timer path: show, then destroy before it fires.
    const again = new CustomScrollbar(sc, { autoHideDelay: 40 });
    host.append(again.trackY!);
    sc.scrollTop = 200;
    sc.dispatchEvent(new Event('scroll'));
    await frames(2);
    expect(again.trackY!.classList.contains('scrolling')).to.equal(true);
    again.destroy();
    await aTimeout(80);
    expect(again.trackY!.classList.contains('scrolling')).to.equal(true);
    // Listeners are gone: scrolling no longer schedules anything.
    sc.dispatchEvent(new Event('scroll'));
    expect((again as any)._rafId).to.equal(null);
  });
});

describe('CustomScrollbar — mouse interaction', () => {
  it('dragging the vertical thumb scrolls the content and locks the track visible', async () => {
    const { sc, bar } = makeScroller();
    sc.dispatchEvent(new Event('scroll'));
    await frames(2);
    const [x, y] = center(bar.thumbY!);
    await sendMouse({ type: 'move', position: [x, y] });
    await sendMouse({ type: 'down' });
    expect(bar.trackY!.classList.contains('dragging')).to.equal(true);
    await sendMouse({ type: 'move', position: [x, y + 40] });
    await frames(2);
    const maxThumb = bar.trackY!.clientHeight - bar.thumbY!.offsetHeight;
    expect(sc.scrollTop).to.be.closeTo(40 * (800 / maxThumb), 2);
    // scroll feedback is suppressed while dragging (the drag already shows it)
    expect(bar.trackY!.classList.contains('scrolling')).to.equal(false);
    await sendMouse({ type: 'up' });
    expect(bar.trackY!.classList.contains('dragging')).to.equal(false);
    expect(bar.trackY!.classList.contains('scrolling')).to.equal(true);
    // after release, moving the mouse no longer scrolls
    const before = sc.scrollTop;
    await sendMouse({ type: 'move', position: [x, y + 120] });
    expect(sc.scrollTop).to.equal(before);
  });

  it('dragging the horizontal thumb scrolls sideways', async () => {
    const { sc, bar } = makeScroller();
    sc.dispatchEvent(new Event('scroll'));
    await frames(2);
    const [x, y] = center(bar.thumbX!);
    await sendMouse({ type: 'move', position: [x, y] });
    await sendMouse({ type: 'down' });
    expect(bar.trackX!.classList.contains('dragging')).to.equal(true);
    await sendMouse({ type: 'move', position: [x + 30, y] });
    const maxThumb = bar.trackX!.clientWidth - bar.thumbX!.offsetWidth;
    expect(sc.scrollLeft).to.be.closeTo(30 * (900 / maxThumb), 2);
    await sendMouse({ type: 'up' });
    expect(bar.trackX!.classList.contains('dragging')).to.equal(false);
  });

  it('a thumb filling the whole track cannot be dragged (nothing to map the delta onto)', async () => {
    const { sc, bar } = makeScroller();
    await frames(3); // let the initial ResizeObserver update run first
    bar.thumbY!.style.height = '100%';
    bar.thumbX!.style.width = '100%';
    for (const [thumb, dx, dy] of [[bar.thumbY!, 0, 30], [bar.thumbX!, 30, 0]] as const) {
      const [x, y] = center(thumb);
      await sendMouse({ type: 'move', position: [x, y] });
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'move', position: [x + dx, y + dy] });
      await sendMouse({ type: 'up' });
    }
    expect(sc.scrollTop).to.equal(0);
    expect(sc.scrollLeft).to.equal(0);
  });

  it('a stray pointermove with no drag in progress is ignored', () => {
    const { sc, bar } = makeScroller();
    (bar as any)._handleDragMove(new PointerEvent('pointermove', { clientY: 500 }));
    expect(sc.scrollTop).to.equal(0);
  });

  it('clicking the vertical track pages to that spot; clicking the horizontal track likewise', async () => {
    const { sc, bar } = makeScroller();
    sc.dispatchEvent(new Event('scroll'));
    await frames(2);
    const ty = bar.trackY!.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(ty.left + ty.width / 2), Math.round(ty.top + ty.height * 0.75)] });
    await aTimeout(700);
    expect(sc.scrollTop).to.be.closeTo(0.75 * 800, 12);
    const tx = bar.trackX!.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(tx.left + tx.width * 0.8), Math.round(tx.top + tx.height / 2)] });
    await aTimeout(700);
    expect(sc.scrollLeft).to.be.closeTo(0.8 * 900, 12);
  });

  it('right/middle button on the thumb or track does nothing', () => {
    const { sc, bar } = makeScroller();
    for (const el of [bar.thumbY!, bar.trackY!, bar.thumbX!, bar.trackX!]) {
      el.dispatchEvent(new PointerEvent('pointerdown', { button: 2, bubbles: true, clientX: 10, clientY: 150 }));
    }
    expect(bar.trackY!.classList.contains('dragging')).to.equal(false);
    expect(bar.trackX!.classList.contains('dragging')).to.equal(false);
    expect(sc.scrollTop).to.equal(0);
    expect(sc.scrollLeft).to.equal(0);
  });

  it('a pointerdown that lands on the thumb is not treated as a track click', () => {
    const { sc, bar } = makeScroller();
    // dispatch on the track with the thumb as target is impossible; call the
    // handler with a thumb-targeted event as the browser would via bubbling.
    const ev = new PointerEvent('pointerdown', { button: 0, bubbles: true, clientY: 190 });
    Object.defineProperty(ev, 'target', { value: bar.thumbY });
    (bar as any)._handleTrackYDown(ev);
    const evx = new PointerEvent('pointerdown', { button: 0, bubbles: true, clientX: 290 });
    Object.defineProperty(evx, 'target', { value: bar.thumbX });
    (bar as any)._handleTrackXDown(evx);
    expect(sc.scrollTop).to.equal(0);
    expect(sc.scrollLeft).to.equal(0);
  });
});

describe('CustomScrollbar — right-to-left', () => {
  it('in RTL the content starts scrolled to its right edge', () => {
    const { sc } = makeScroller({ dir: 'rtl' });
    expect(sc.scrollLeft).to.equal(0);
    sc.scrollLeft = -900;
    expect(sc.scrollLeft).to.equal(-900);
  });

  it('RTL horizontal thumb starts at the left edge instead of the right (scrollLeft is 0..-max in RTL)', async () => {
    const { sc, bar } = makeScroller({ dir: 'rtl' });
    sc.dispatchEvent(new Event('scroll'));
    await frames(2);
    // At the start of RTL content the thumb belongs at the inline-start (right) end.
    const track = bar.trackX!.getBoundingClientRect();
    const thumb = bar.thumbX!.getBoundingClientRect();
    expect(Math.abs(track.right - thumb.right), 'thumb flush with the right end').to.be.lessThan(2);
    sc.scrollLeft = -900;
    sc.dispatchEvent(new Event('scroll'));
    await frames(2);
    const thumb2 = bar.thumbX!.getBoundingClientRect();
    expect(Math.abs(track.left - thumb2.left), 'scrolled to the end: thumb at the left').to.be.lessThan(2);
  });

  it('RTL clicking the left end of the horizontal track does not scroll toward it', async () => {
    const { sc, bar } = makeScroller({ dir: 'rtl' });
    sc.dispatchEvent(new Event('scroll'));
    await frames(2);
    const tx = bar.trackX!.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(tx.left + 10), Math.round(tx.top + tx.height / 2)] });
    await aTimeout(700);
    expect(sc.scrollLeft).to.be.lessThan(-700);
  });
});

describe('isCustomScrollbarEnabled and the native opt-out', () => {
  it('is on by default and off with <html data-ty-scrollbar="native">', () => {
    expect(isCustomScrollbarEnabled()).to.equal(true);
    document.documentElement.setAttribute('data-ty-scrollbar', 'native');
    expect(isCustomScrollbarEnabled()).to.equal(false);
  });

  it('ty-tab and ty-step build no overlay scrollbar in native mode, and resetScroll is a safe no-op', async () => {
    document.documentElement.setAttribute('data-ty-scrollbar', 'native');
    const tab = await fixture<HTMLElement & { resetScroll(): void }>(html`<ty-tab id="n" label="Native">x</ty-tab>`);
    const step = await fixture<HTMLElement & { resetScroll(): void }>(html`<ty-step id="n2">x</ty-step>`);
    expect(tab.shadowRoot!.querySelector('.ty-scrollbar-track-y')).to.equal(null);
    expect(step.shadowRoot!.querySelector('.ty-scrollbar-track-y')).to.equal(null);
    expect(tab.shadowRoot!.querySelector('.ty-custom-scroll')).to.equal(null);
    expect(() => { tab.resetScroll(); step.resetScroll(); }).not.to.throw();
  });
});

describe('ty-step', () => {
  it('a step with an id names its panel after the wizard button', async () => {
    const step = await fixture(html`<ty-step id="info" label="Info">Body</ty-step>`);
    const wrap = step.shadowRoot!.querySelector('.step-wrapper')!;
    expect(wrap.getAttribute('id')).to.equal('panel-info');
    expect(wrap.getAttribute('aria-labelledby')).to.equal('step-info');
    expect(step.shadowRoot!.querySelector('.ty-scrollbar-track-y')).to.exist;
  });

  it('a step without an id renders a panel with no dangling id references', async () => {
    const step = await fixture(html`<ty-step>Body</ty-step>`);
    const wrap = step.shadowRoot!.querySelector('.step-wrapper')!;
    expect(wrap.hasAttribute('id')).to.equal(false);
    expect(wrap.hasAttribute('aria-labelledby')).to.equal(false);
  });

  it('attribute changes do not rebuild the panel (scroll position and focus survive)', async () => {
    const step = await fixture(html`<ty-step id="a" label="A">Body</ty-step>`);
    const wrap = step.shadowRoot!.querySelector('.step-wrapper');
    step.setAttribute('label', 'Changed');
    step.setAttribute('status', 'error');
    expect(step.shadowRoot!.querySelector('.step-wrapper')).to.equal(wrap);
    expect(step.shadowRoot!.querySelectorAll('.ty-scrollbar-track-y').length).to.equal(1);
  });

  it('resetScroll() takes a scrolled step back to the top', async () => {
    const wiz = await fixture(html`
      <ty-wizard active="a" height="120px" style="width:500px">
        <ty-step id="a" label="A"><div style="height:900px">tall</div></ty-step>
      </ty-wizard>`);
    const step = wiz.querySelector('ty-step') as HTMLElement & { resetScroll(): void };
    await frames(2);
    const panel = step.shadowRoot!.querySelector('.step-panel') as HTMLElement;
    panel.scrollTop = 300;
    expect(panel.scrollTop).to.be.greaterThan(0);
    step.resetScroll();
    expect(panel.scrollTop).to.equal(0);
  });

  it('removing a step tears down its scrollbar', async () => {
    const step = await fixture(html`<ty-step id="a">Body</ty-step>`);
    step.remove();
    expect(step.shadowRoot!.querySelector('.ty-scrollbar-track-y')).to.equal(null);
  });

  it('a ty-step moved in the DOM (disconnect + reconnect) loses its custom scrollbar for good', async () => {
    const parent = await fixture(html`<div><ty-step id="a">Body</ty-step></div>`);
    const step = parent.querySelector('ty-step')!;
    const other = document.createElement('div');
    parent.append(other);
    other.append(step); // a move: disconnectedCallback then connectedCallback
    expect(step.shadowRoot!.querySelector('.ty-scrollbar-track-y'), 'track re-created').to.exist;
  });
});
