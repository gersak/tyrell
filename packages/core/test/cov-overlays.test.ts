import { fixture, html, expect, nextFrame, aTimeout } from '@open-wc/testing';
import '../lib/components/tooltip.js';
import '../lib/components/popup.js';
import '../lib/components/modal.js';
import {
  lockScroll, unlockScroll, forceUnlockAll, enableDebug, disableDebug,
  getActiveLocks, isLocked, isLockedBy, getLockState,
} from '../lib/utils/scroll-lock.js';
import {
  findBestPosition, computeAnchoredPosition, placementToAnchored, preferenceChain,
} from '../lib/utils/positioning.js';
import { isMobileTouch } from '../lib/utils/mobile.js';

/**
 * Overlays: ty-tooltip, ty-popup, ty-modal and the utils under them
 * (scroll-lock, positioning, mobile). Real user paths: hover/focus/leave,
 * Escape, outside click, the close button, a close request from content,
 * a native close, flavors, attribute changes while open.
 */

const frames = async (n = 2) => { for (let i = 0; i < n; i++) await nextFrame(); };

// ---------------------------------------------------------------- tooltip

const popoverOf = (anchor: Element) =>
  document.getElementById((anchor.getAttribute('aria-describedby') || '').split(/\s+/).pop()!) as HTMLElement;
const isShown = (p: HTMLElement) => p.matches(':popover-open');
const enter = (a: Element) => a.dispatchEvent(new MouseEvent('mouseenter'));
const leave = (a: Element) => a.dispatchEvent(new MouseEvent('mouseleave'));

async function tooltip(attrs = 'delay="0"', text = 'Tip text') {
  const wrap = (await fixture(`<div style="padding:80px"><button id="a">Hover me<ty-tooltip ${attrs}>${text}</ty-tooltip></button></div>`)) as HTMLElement;
  const anchor = wrap.querySelector('#a') as HTMLButtonElement;
  const tip = wrap.querySelector('ty-tooltip') as any;
  return { wrap, anchor, tip, popover: popoverOf(anchor) };
}

describe('ty-tooltip — hover, leave, delay', () => {
  it('waits out the delay on hover, then shows next to its anchor', async () => {
    const { anchor, popover, tip } = await tooltip('delay="80"');
    enter(anchor);
    await aTimeout(30);
    expect(isShown(popover), 'not before the delay').to.equal(false);
    await aTimeout(90);
    expect(isShown(popover)).to.equal(true);
    expect(tip._open).to.equal(true);
    expect(popover.dataset.side, 'default placement top').to.equal('top');
    const a = anchor.getBoundingClientRect();
    const p = popover.getBoundingClientRect();
    expect(p.bottom).to.be.at.most(a.top + 1);
  });

  it('leaving hides after a grace period; coming back in time keeps it', async () => {
    const { anchor, popover, tip } = await tooltip();
    enter(anchor);
    await aTimeout(20);
    leave(anchor);
    await aTimeout(50);
    expect(isShown(popover), 'still visible inside the grace period').to.equal(true);
    enter(anchor); // cancels the pending hide
    await aTimeout(260);
    expect(isShown(popover)).to.equal(true);
    leave(anchor);
    await aTimeout(260);
    expect(isShown(popover)).to.equal(false);
    expect(tip._open).to.equal(false);
  });

  it('focus shows it, blur hides it (keyboard path)', async () => {
    const { anchor, popover } = await tooltip();
    anchor.focus();
    await aTimeout(20);
    expect(isShown(popover)).to.equal(true);
    anchor.blur();
    await aTimeout(260);
    expect(isShown(popover)).to.equal(false);
  });

  it('Escape hides it; other keys do not', async () => {
    const { anchor, popover } = await tooltip();
    enter(anchor);
    await aTimeout(20);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(isShown(popover)).to.equal(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(isShown(popover)).to.equal(false);
  });

  it('a non-numeric delay or offset falls back to the defaults', async () => {
    const { anchor, popover } = await tooltip('delay="soon" offset="far"');
    enter(anchor);
    await aTimeout(100);
    expect(isShown(popover), 'default 600ms delay, not 0').to.equal(false);
    leave(anchor);
  });

  for (const placement of ['bottom', 'left', 'right']) {
    it(`placement="${placement}" puts it on that side`, async () => {
      const { anchor, popover } = await tooltip(`delay="0" placement="${placement}"`);
      enter(anchor);
      await aTimeout(20);
      expect(popover.dataset.side).to.equal(placement);
      const a = anchor.getBoundingClientRect();
      const p = popover.getBoundingClientRect();
      if (placement === 'bottom') expect(p.top).to.be.at.least(a.bottom - 1);
      if (placement === 'left') expect(p.right).to.be.at.most(a.left + 1);
      if (placement === 'right') expect(p.left).to.be.at.least(a.right - 1);
    });
  }
});

describe('ty-tooltip — disabled', () => {
  it('disabled never shows', async () => {
    const { anchor, popover } = await tooltip('delay="0" disabled');
    enter(anchor);
    await aTimeout(30);
    expect(isShown(popover)).to.equal(false);
  });

  it('disabling while open hides it at once; enabling again shows on the next hover', async () => {
    const { anchor, popover, tip } = await tooltip();
    enter(anchor);
    await aTimeout(20);
    expect(isShown(popover)).to.equal(true);
    tip.setAttribute('disabled', '');
    expect(isShown(popover)).to.equal(false);
    tip.removeAttribute('disabled');
    enter(anchor);
    await aTimeout(20);
    expect(isShown(popover)).to.equal(true);
  });
});

describe('ty-tooltip — flavors', () => {
  const cases: Array<[string | null, string, string]> = [
    // [flavor attr, data-flavor, background var]
    [null, 'neutral', 'var(--ty-tooltip-bg, #262626)'],
    ['dark', 'dark', 'var(--ty-tooltip-bg, #262626)'],
    ['primary', 'primary', 'var(--ty-solid-primary, var(--ty-tooltip-bg, #262626))'],
    ['success+', 'success+', 'var(--ty-solid-success-strong, var(--ty-tooltip-bg, #262626))'],
    ['danger-', 'danger-', 'var(--ty-solid-danger-soft, var(--ty-tooltip-bg, #262626))'],
    ['dark+', 'dark+', 'var(--ty-solid-neutral-strong, var(--ty-tooltip-bg, #262626))'],
    ['brand', 'brand', 'var(--ty-solid-brand, var(--ty-tooltip-bg, #262626))'],
    ['1bad; color:red', 'neutral', 'var(--ty-tooltip-bg, #262626)'],
  ];
  for (const [attr, flavor, bg] of cases) {
    it(`flavor=${JSON.stringify(attr)} → ${flavor}`, async () => {
      const { popover } = await tooltip(attr === null ? '' : `flavor="${attr}"`);
      expect(popover.getAttribute('data-flavor')).to.equal(flavor);
      expect(popover.style.background).to.equal(bg);
    });
  }

  it('a live flavor change restyles the open tooltip', async () => {
    const { anchor, popover, tip } = await tooltip();
    enter(anchor);
    await aTimeout(20);
    tip.setAttribute('flavor', 'warning');
    expect(popover.style.background).to.contain('--ty-solid-warning');
    expect(popover.style.borderColor).to.equal('transparent');
    tip.setAttribute('flavor', 'neutral');
    expect(popover.style.background).to.equal('var(--ty-tooltip-bg, #262626)');
  });

  it('placement/offset changes take effect on the next show', async () => {
    const { anchor, popover, tip } = await tooltip();
    tip.setAttribute('placement', 'bottom');
    tip.setAttribute('offset', '20');
    enter(anchor);
    await aTimeout(250); // past the 120ms entrance slide
    expect(popover.dataset.side).to.equal('bottom');
    const gap = popover.getBoundingClientRect().top - anchor.getBoundingClientRect().bottom;
    expect(gap).to.be.closeTo(20, 2);
  });
});

describe('ty-tooltip — follows its anchor, cleans up', () => {
  it('follows the anchor when its scroller scrolls', async () => {
    const wrap = (await fixture(html`
      <div id="sc" style="height:300px; overflow:auto; padding-top:60px">
        <div style="height:1000px"><button id="a">Hover<ty-tooltip delay="0" placement="bottom">Tip</ty-tooltip></button></div>
      </div>`)) as HTMLElement;
    const anchor = wrap.querySelector('#a')!;
    const popover = popoverOf(anchor);
    enter(anchor);
    await aTimeout(250);
    const gap = () => popover.getBoundingClientRect().top - anchor.getBoundingClientRect().bottom;
    expect(gap()).to.be.closeTo(8, 2);
    wrap.scrollTop = 30;
    wrap.dispatchEvent(new Event('scroll'));
    wrap.dispatchEvent(new Event('scroll')); // same frame: one update
    await frames(2);
    expect(gap(), 'still 8px under the anchor after scrolling').to.be.closeTo(8, 2);
  });

  it('window resize repositions (debounced) without errors', async () => {
    const { anchor, popover } = await tooltip();
    enter(anchor);
    await aTimeout(20);
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('resize'));
    await aTimeout(30);
    expect(isShown(popover)).to.equal(true);
  });

  it('removed while open with a scroll update pending: popover gone, no errors', async () => {
    const { wrap, anchor, popover } = await tooltip();
    enter(anchor);
    await aTimeout(20);
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    wrap.remove();
    await frames(2);
    await aTimeout(20);
    expect(popover.isConnected).to.equal(false);
  });

  it('disconnect keeps the anchor\'s other aria-describedby ids', async () => {
    const wrap = (await fixture(`<div><button id="a" aria-describedby="hint">x<ty-tooltip>T</ty-tooltip></button><span id="hint">h</span></div>`)) as HTMLElement;
    const anchor = wrap.querySelector('#a')!;
    expect(anchor.getAttribute('aria-describedby')!.split(' ').length).to.equal(2);
    wrap.querySelector('ty-tooltip')!.remove();
    expect(anchor.getAttribute('aria-describedby')).to.equal('hint');
  });

  it('a tooltip with no parent element (direct shadow-root child) mounts without throwing', async () => {
    const host = (await fixture(html`<div></div>`)) as HTMLElement;
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<ty-tooltip>orphan</ty-tooltip>';
    expect(root.querySelector('ty-tooltip')!.shadowRoot).to.exist;
  });

  it('its popover removed by a body morph: the next hover does not throw', async () => {
    const { anchor, popover } = await tooltip();
    popover.remove(); // e.g. a morph of <body> drops the stray popover div
    enter(anchor);
    await aTimeout(20);
    expect(true).to.equal(true);
  });

  it('popover removed by a body morph is re-attached on the next show', async () => {
    const { anchor, popover } = await tooltip();
    popover.remove();
    enter(anchor);
    await aTimeout(20);
    const now = popoverOf(anchor);
    expect(now?.isConnected, 'a connected popover exists').to.equal(true);
    expect(isShown(now)).to.equal(true);
  });
});

// ---------------------------------------------------------------- popup

const popupDialog = (p: any) => p.shadowRoot.querySelector('.popup-dialog') as HTMLDialogElement;
const pdown = (el: Element) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, cancelable: true }));

async function popup(attrs = '') {
  const wrap = (await fixture(`<div style="padding:100px"><button id="a">Open<ty-popup id="p" ${attrs}><div id="c" style="width:120px;height:60px"><input id="in"></div></ty-popup></button></div>`)) as HTMLElement;
  const anchor = wrap.querySelector('#a') as HTMLElement;
  const p = wrap.querySelector('#p') as any;
  return { wrap, anchor, p, dialog: popupDialog(p) };
}

describe('ty-popup — anchor toggling', () => {
  afterEach(() => forceUnlockAll());

  it('pointerdown on the anchor opens, again closes (toggle)', async () => {
    const { anchor, p, dialog } = await popup();
    pdown(anchor);
    await frames(3);
    expect(dialog.open).to.equal(true);
    expect(dialog.classList.contains('open')).to.equal(true);
    expect(isLockedBy(`popup-p`)).to.equal(true);
    pdown(anchor);
    await aTimeout(300);
    expect(dialog.open).to.equal(false);
    expect(isLockedBy('popup-p')).to.equal(false);
    expect(p.isConnected).to.equal(true);
  });

  it('the click following a pointerdown is not a second toggle', async () => {
    const { anchor, dialog } = await popup();
    pdown(anchor);
    anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await frames(3);
    expect(dialog.open).to.equal(true);
  });

  it('a mouse click (detail 1) without pointerdown does not toggle', async () => {
    const { anchor, dialog } = await popup();
    anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await frames(3);
    expect(dialog.open).to.equal(false);
  });

  it('a click from content inside the popup (detail 0) does not toggle it', async () => {
    const { p, dialog } = await popup();
    p.openPopup();
    await frames(3);
    (p.querySelector('#c') as HTMLElement).click();
    await aTimeout(250);
    expect(dialog.open).to.equal(true);
  });

  it('togglePopup() toggles programmatically', async () => {
    const { p, dialog } = await popup();
    p.togglePopup();
    await frames(3);
    expect(dialog.open).to.equal(true);
    p.togglePopup();
    await aTimeout(300);
    expect(dialog.open).to.equal(false);
  });

  it('a non-numeric offset falls back to 8px', async () => {
    const { anchor, p, dialog } = await popup('offset="lots" placement="bottom-start"');
    p.openPopup();
    await frames(3);
    expect(dialog.dataset.side).to.equal('bottom');
    expect(p.style.getPropertyValue('--ty-popup-y')).to.not.equal('0px');
    expect(anchor.isConnected).to.equal(true);
  });
});

describe('ty-popup — closing paths', () => {
  afterEach(() => forceUnlockAll());

  it('backdrop pointerdown closes; with disable-close it stays', async () => {
    const { p, dialog } = await popup();
    p.openPopup();
    await frames(3);
    dialog.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    await aTimeout(300);
    expect(dialog.open).to.equal(false);

    p.setAttribute('disable-close', '');
    p.openPopup();
    await frames(3);
    dialog.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    await aTimeout(300);
    expect(dialog.open, 'disable-close keeps it').to.equal(true);
    p.closePopup();
    await aTimeout(300);
    expect(dialog.open, 'closePopup() is forced').to.equal(false);
  });

  it('pointerdown on the content does not close it', async () => {
    const { p, dialog } = await popup();
    p.openPopup();
    await frames(3);
    pdown(p.querySelector('#in'));
    await aTimeout(250);
    expect(dialog.open).to.equal(true);
  });

  it('ty:close-popup from content closes it even with disable-close, and does not bubble out', async () => {
    const { wrap, p, dialog } = await popup('disable-close');
    let escaped = 0;
    wrap.addEventListener('ty:close-popup', () => escaped++);
    p.openPopup();
    await frames(3);
    p.querySelector('#in').dispatchEvent(new CustomEvent('ty:close-popup', { bubbles: true, composed: true }));
    await aTimeout(300);
    expect(dialog.open).to.equal(false);
    expect(escaped).to.equal(0);
  });

  it('the native cancel (close request) is refused with disable-close, allowed without', async () => {
    const { p, dialog } = await popup('disable-close');
    p.openPopup();
    await frames(3);
    const c1 = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(c1);
    expect(c1.defaultPrevented).to.equal(true);
    p.removeAttribute('disable-close');
    const c2 = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(c2);
    expect(c2.defaultPrevented).to.equal(false);
    p.closePopup();
  });

  it('openPopup() on a detached popup does nothing (no lock leak)', async () => {
    const { p } = await popup();
    p.remove();
    p.openPopup();
    await frames(2);
    expect(getActiveLocks().size).to.equal(0);
  });

  it('removed in the frame it opens: no errors, no lock left', async () => {
    const { p } = await popup();
    p.openPopup();
    p.remove();
    await frames(3);
    expect(getActiveLocks().size).to.equal(0);
  });

  it('placement / offset changed while open re-render without closing', async () => {
    const { p, dialog } = await popup();
    p.openPopup();
    await frames(3);
    p.setAttribute('placement', 'top');
    p.setAttribute('offset', '4');
    expect(dialog.open).to.equal(true);
    p.closePopup();
    await aTimeout(300);
    p.openPopup();
    await frames(3);
    expect(dialog.dataset.side).to.equal('top');
    expect(dialog.getBoundingClientRect().bottom).to.be.at.most(p.parentElement.getBoundingClientRect().top + 16);
  });

  it('switching to manual detaches the anchor; back to auto re-wires it', async () => {
    const { anchor, p, dialog } = await popup();
    p.setAttribute('manual', '');
    expect(anchor.hasAttribute('aria-haspopup')).to.equal(false);
    pdown(anchor);
    await frames(3);
    expect(dialog.open).to.equal(false);
    p.removeAttribute('manual');
    expect(anchor.getAttribute('aria-haspopup')).to.equal('dialog');
    pdown(anchor);
    await frames(3);
    expect(dialog.open).to.equal(true);
  });

  it('Escape from a native modal dialog nested in the popup leaves the popup open', async () => {
    const wrap = (await fixture(`<div><button id="a">Open<ty-popup id="p"><div><dialog id="n"><input id="ni"></dialog></div></ty-popup></button></div>`)) as HTMLElement;
    const p = wrap.querySelector('#p') as any;
    p.openPopup();
    await frames(3);
    const nested = wrap.querySelector('#n') as HTMLDialogElement;
    nested.showModal();
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
    wrap.querySelector('#ni')!.dispatchEvent(e);
    await aTimeout(250);
    expect(popupDialog(p).open).to.equal(true);
    nested.close();
    p.closePopup();
  });
});

// ---------------------------------------------------------------- modal

const modalDialog = (m: any) => m.shadowRoot.querySelector('.ty-modal-dialog') as HTMLDialogElement;

async function modal(attrs = 'open') {
  const m = (await fixture(`<ty-modal ${attrs}><div id="body" style="width:200px;height:80px"><input id="mi"></div></ty-modal>`)) as any;
  const reasons: string[] = [];
  m.addEventListener('close', (e: CustomEvent) => reasons.push(e.detail.reason));
  return { m, dialog: modalDialog(m), reasons };
}

describe('ty-modal — closing paths and reasons', () => {
  afterEach(() => forceUnlockAll());

  it('the close button closes with reason "close-button"', async () => {
    const { m, dialog, reasons } = await modal();
    (dialog.querySelector('.close-button') as HTMLElement).click();
    expect(m.open).to.equal(false);
    expect(reasons).to.deep.equal(['close-button']);
  });

  it('prevent-outside-click hides the close button too', async () => {
    const { dialog, m } = await modal('open prevent-outside-click');
    expect((dialog.querySelector('.close-button') as HTMLElement).style.display).to.equal('none');
    m.preventOutsideClick = false;
    expect((dialog.querySelector('.close-button') as HTMLElement).style.display).to.equal('');
  });

  it('hovering the content hides the close button; leaving shows it', async () => {
    const { dialog } = await modal();
    const content = dialog.querySelector('.modal-content')!;
    const btn = dialog.querySelector('.close-button')!;
    content.dispatchEvent(new MouseEvent('mouseenter'));
    expect(btn.classList.contains('hide')).to.equal(true);
    content.dispatchEvent(new MouseEvent('mouseleave'));
    expect(btn.classList.contains('hide')).to.equal(false);
  });

  it('beforeclose preventDefault keeps it open; hide({force}) skips beforeclose', async () => {
    const { m, reasons } = await modal();
    const seen: string[] = [];
    m.addEventListener('beforeclose', (e: CustomEvent) => { seen.push(e.detail.reason); e.preventDefault(); });
    m.hide();
    expect(m.open).to.equal(true);
    expect(seen).to.deep.equal(['programmatic']);
    m.hide({ force: true });
    expect(m.open).to.equal(false);
    expect(reasons).to.deep.equal(['programmatic']);
  });

  it('backdrop click closes with "backdrop"; a click on the content does not', async () => {
    const { m, dialog, reasons } = await modal();
    (m.querySelector('#body') as HTMLElement).click();
    expect(m.open).to.equal(true);
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(m.open).to.equal(false);
    expect(reasons).to.deep.equal(['backdrop']);
  });

  it('the native cancel closes with "escape"; with prevent-escape it is refused', async () => {
    const { m, dialog, reasons } = await modal('open prevent-escape');
    const c = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(c);
    expect(c.defaultPrevented).to.equal(true);
    expect(m.open).to.equal(true);
    m.preventEscape = false;
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(m.open).to.equal(false);
    expect(reasons).to.deep.equal(['escape']);
  });

  it('a native dialog.close(value) syncs the attribute and reports "native" + returnValue', async () => {
    const { m, dialog } = await modal();
    const details: any[] = [];
    m.addEventListener('close', (e: CustomEvent) => details.push(e.detail));
    dialog.close('ok');
    await frames(2);
    await aTimeout(20);
    expect(m.hasAttribute('open')).to.equal(false);
    expect(details).to.deep.equal([{ reason: 'native', returnValue: 'ok' }]);
    expect(isLocked()).to.equal(false);
  });

  it('show() opens; open attribute "false" counts as closed', async () => {
    const { m, dialog } = await modal('open="false"');
    expect(m.open).to.equal(false);
    expect(dialog.open).to.equal(false);
    m.show();
    expect(dialog.open).to.equal(true);
    m.hide({ force: true });
  });

  it('boolean property round-trips (noZoom, sheet, noBackdrop)', async () => {
    const { m } = await modal('');
    for (const [prop, attr] of [['noZoom', 'no-zoom'], ['sheet', 'sheet'], ['noBackdrop', 'no-backdrop'], ['preventOutsideClick', 'prevent-outside-click'], ['preventEscape', 'prevent-escape']]) {
      m[prop] = true;
      expect(m[prop], prop).to.equal(true);
      expect(m.hasAttribute(attr)).to.equal(true);
      m[prop] = 'false';
      expect(m[prop], `${prop} "false"`).to.equal(false);
      expect(m.hasAttribute(attr)).to.equal(false);
    }
  });

  it('Escape inside a native modal dialog nested in the modal leaves the modal open', async () => {
    const m = (await fixture(`<ty-modal open><div><dialog id="n"><input id="ni"></dialog></div></ty-modal>`)) as any;
    const nested = m.querySelector('#n') as HTMLDialogElement;
    nested.showModal();
    m.querySelector('#ni').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    expect(m.open).to.equal(true);
    // Escape from the page while the nested dialog is open: the nested one owns it.
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
    document.body.dispatchEvent(e);
    expect(m.open).to.equal(true);
    nested.close();
    m.hide({ force: true });
  });

  it('Escape from the page: a native dialog inside a closed popup inside the modal still owns it', async () => {
    const m = (await fixture(`<ty-modal open><ty-popup manual><dialog id="n">x</dialog></ty-popup></ty-modal>`)) as any;
    const nested = m.querySelector('#n') as HTMLDialogElement;
    nested.showModal();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    expect(m.open).to.equal(true);
    nested.close();
    m.hide({ force: true });
  });

  it('a nested ty-popup open in the modal owns Escape from the page; closing the modal closes it', async () => {
    const m = (await fixture(`<ty-modal open><button>o<ty-popup id="np"><div>in</div></ty-popup></button></ty-modal>`)) as any;
    const p = m.querySelector('#np') as any;
    p.openPopup();
    await frames(3);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    expect(m.open, 'popup open: modal stays').to.equal(true);
    m.hide({ force: true });
    await aTimeout(10);
    expect(popupDialog(p).open).to.equal(false);
    expect(getActiveLocks().size).to.equal(0);
  });

  it('page Escape with prevent-escape is swallowed and the modal stays', async () => {
    const { m } = await modal('open prevent-escape');
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(e);
    expect(e.defaultPrevented).to.equal(true);
    expect(m.open).to.equal(true);
    m.hide({ force: true });
  });
});

// ---------------------------------------------------------------- scroll-lock

describe('scroll-lock API', () => {
  afterEach(() => { forceUnlockAll(); disableDebug(); });

  it('ref-counted by id: same id twice is one lock, unknown ids are ignored', () => {
    lockScroll('a');
    lockScroll('a');
    lockScroll('b');
    expect(Array.from(getActiveLocks()).sort()).to.deep.equal(['a', 'b']);
    unlockScroll('zzz');
    unlockScroll('a');
    expect(isLocked()).to.equal(true);
    expect(isLockedBy('a')).to.equal(false);
    expect(isLockedBy('b')).to.equal(true);
    expect(getLockState().activeLocks).to.deep.equal(['b']);
    unlockScroll('b');
    expect(isLocked()).to.equal(false);
    expect(document.documentElement.classList.contains('ty-scroll-locked')).to.equal(false);
  });

  it('remembers the scroll position and keeps the layout width (scrollbar gutter)', async () => {
    const tall = document.createElement('div');
    tall.style.height = '3000px';
    document.body.appendChild(tall);
    window.scrollTo(0, 120);
    const sbw = window.innerWidth - document.documentElement.clientWidth;
    lockScroll('x');
    expect(getLockState().scrollY).to.equal(120);
    expect(document.documentElement.style.overflow).to.equal('hidden');
    if (sbw > 0) expect(document.documentElement.style.paddingRight).to.equal(`${sbw}px`);
    unlockScroll('x');
    expect(document.documentElement.style.paddingRight).to.equal('');
    window.scrollTo(0, 0);
    tall.remove();
  });

  it('debug mode logs lock/unlock', () => {
    const logs: string[] = [];
    const orig = console.log;
    console.log = (...a: any[]) => logs.push(String(a[0]));
    try {
      enableDebug();
      lockScroll('d');
      unlockScroll('d');
      disableDebug();
    } finally { console.log = orig; }
    expect(logs.some((l) => l.includes('Locking'))).to.equal(true);
    expect(logs.some((l) => l.includes('Unlocking'))).to.equal(true);
  });
});

describe('scroll-lock guard — the less common inputs', () => {
  afterEach(() => forceUnlockAll());
  const fire = (t: EventTarget, e: Event) => { t.dispatchEvent(e); return e.defaultPrevented; };
  const wheel = (init: WheelEventInit) => new WheelEvent('wheel', { bubbles: true, composed: true, cancelable: true, ...init });
  const kd = (key: string, init: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });

  it('pinch-zoom (ctrl+wheel) and zero-delta wheels pass; shift+wheel scrolls sideways', async () => {
    const b = (await fixture(html`<button>b</button>`)) as HTMLElement;
    lockScroll('g');
    expect(fire(b, wheel({ deltaY: 100, ctrlKey: true }))).to.equal(false);
    expect(fire(b, wheel({ deltaY: 0 }))).to.equal(false);
    expect(fire(b, wheel({ deltaY: 100, shiftKey: true }))).to.equal(true);
    expect(fire(b, wheel({ deltaX: 100 }))).to.equal(true);
  });

  it('non-cancelable or multi-touch moves are left alone', async () => {
    const b = (await fixture(html`<div style="height:50px"></div>`)) as HTMLElement;
    lockScroll('g');
    const t = (id: number, y: number) => new Touch({ identifier: id, target: b, clientX: 10, clientY: y });
    b.dispatchEvent(new TouchEvent('touchstart', { touches: [t(1, 100), t(2, 100)], bubbles: true }));
    expect(fire(b, new TouchEvent('touchmove', { touches: [t(1, 50), t(2, 50)], bubbles: true, cancelable: true }))).to.equal(false);
    expect(fire(b, new TouchEvent('touchmove', { touches: [t(1, 50)], bubbles: true, cancelable: false }))).to.equal(false);
    b.dispatchEvent(new TouchEvent('touchstart', { touches: [t(1, 100)], bubbles: true }));
    const side = new Touch({ identifier: 1, target: b, clientX: 60, clientY: 99 });
    expect(fire(b, new TouchEvent('touchmove', { touches: [side], bubbles: true, cancelable: true })), 'horizontal swipe on the page').to.equal(true);
  });

  it('keys: modifiers and already-handled keys pass; unknown keys pass', async () => {
    const b = (await fixture(html`<div tabindex="0">x</div>`)) as HTMLElement;
    lockScroll('g');
    expect(fire(b, kd('PageDown', { altKey: true }))).to.equal(false);
    expect(fire(b, kd('End', { metaKey: true }))).to.equal(false);
    expect(fire(b, kd('a'))).to.equal(false);
    const handled = kd('ArrowDown');
    handled.preventDefault();
    b.dispatchEvent(handled);
    expect(fire(b, kd('ArrowLeft'))).to.equal(true);
    expect(fire(b, kd(' ', { shiftKey: true })), 'Shift+Space on the page').to.equal(true);
  });

  it('keys belong to editable/choice controls: select, contenteditable, radio arrows, role widgets', async () => {
    const w = (await fixture(html`<div>
      <select id="s"><option>a</option></select>
      <div id="ce" contenteditable="true">e</div>
      <input id="r" type="radio">
      <input id="cb" type="checkbox">
      <a id="l" href="#x">link</a>
      <div id="dlg" role="dialog" tabindex="0">d</div>
      <div id="sl" role="slider" tabindex="0">s</div>
    </div>`)) as HTMLElement;
    lockScroll('g');
    const $ = (id: string) => w.querySelector('#' + id)!;
    expect(fire($('s'), kd('ArrowDown'))).to.equal(false);
    expect(fire($('ce'), kd('End'))).to.equal(false);
    expect(fire($('r'), kd('ArrowRight'))).to.equal(false);
    expect(fire($('r'), kd('PageDown')), 'radio: PageDown is a page scroll').to.equal(true);
    expect(fire($('cb'), kd(' ')), 'Space toggles the checkbox').to.equal(false);
    expect(fire($('l'), kd(' '))).to.equal(false);
    expect(fire($('dlg'), kd('ArrowDown')), 'a dialog role does not own arrows').to.equal(true);
    expect(fire($('sl'), kd('ArrowUp'))).to.equal(false);
  });

  it('an open popover scrolls inside (e.g. a long tooltip/menu), a textarea scrolls even without overflow set', async () => {
    const w = (await fixture(html`<div>
      <div id="pop" popover="manual" style="height:60px; overflow:auto"><div style="height:400px"></div></div>
      <ty-modal open no-backdrop><textarea id="ta" style="height:40px; overflow:visible">${'line\n'.repeat(40)}</textarea></ty-modal>
    </div>`)) as HTMLElement;
    const pop = w.querySelector('#pop') as HTMLElement;
    pop.showPopover();
    lockScroll('g');
    expect(fire(pop, wheel({ deltaY: 50 }))).to.equal(false);
    expect(fire(pop, wheel({ deltaY: -50 })), 'already at the top').to.equal(true);
    const ta = w.querySelector('ty-modal')!.querySelector('#ta')!;
    expect(fire(ta, wheel({ deltaY: 50 }))).to.equal(false);
    pop.hidePopover();
    (w.querySelector('ty-modal') as any).hide({ force: true });
  });
});

// ---------------------------------------------------------------- positioning + mobile

describe('positioning — fallbacks', () => {
  it('nothing fits: least-overflow candidate, nudged back in from the right edge', async () => {
    const w = (await fixture(html`<div>
      <div id="t" style="position:fixed; right:0; top:0; width:40px; height:40px"></div>
      <div id="f" style="position:fixed; width:${window.innerWidth + 200}px; height:${window.innerHeight + 200}px"></div>
    </div>`)) as HTMLElement;
    const pos = findBestPosition({ targetEl: w.querySelector('#t')!, floatingEl: w.querySelector('#f')!, preferences: ['bottom-start'] });
    expect(pos.fits).to.equal(false);
    expect(pos.x, 'pulled left by the right overflow').to.be.below(window.innerWidth - 40);
  });

  it('computeAnchoredPosition: center alignment and side="top" fallbacks', () => {
    const anchorRect = { top: 300, bottom: 330, left: 200, right: 300, width: 100, height: 30 } as DOMRect;
    const c = computeAnchoredPosition({ anchorRect, popupWidth: 60, popupHeight: 40, align: 'center' } as any);
    expect(c.x).to.equal(220);
    const top = computeAnchoredPosition({ anchorRect, popupWidth: 60, popupHeight: 40, side: 'top' } as any);
    expect(top.below, 'room above: opens up').to.equal(false);
    // top requested but no room above: goes below
    const low = { ...anchorRect, top: 10, bottom: 40 } as DOMRect;
    const fb = computeAnchoredPosition({ anchorRect: low, popupWidth: 60, popupHeight: 100, side: 'top' } as any);
    const fb2 = computeAnchoredPosition({ anchorRect: low, popupWidth: 60, popupHeight: 100, side: 'bottom' } as any);
    expect(fb.below).to.equal(true);
    expect(fb2.below).to.equal(true);
  });

  it('placementToAnchored: a bare side aligns start; preferenceChain of a side with align', () => {
    expect(placementToAnchored('bottom' as any)).to.deep.equal({ side: 'bottom', align: 'start' });
    expect(placementToAnchored(undefined as any)).to.deep.equal({ side: 'auto', align: 'start' });
    expect(preferenceChain('left-end' as any)[0]).to.equal('left-end');
  });

  it('isMobileTouch is false on a desktop pointer, true for a huge breakpoint only with coarse pointer', () => {
    expect(isMobileTouch()).to.equal(window.matchMedia('(pointer: coarse) and (max-width: 768px)').matches);
    expect(isMobileTouch(100000)).to.equal(window.matchMedia('(pointer: coarse)').matches);
  });
});
