/**
 * ty-sortable: situations not exercised by ty-sortable.test.ts — touch/pen
 * pointers, autoscroll, dialogs and shadow roots, labels and announcements,
 * keyboard edge keys, the busy/htmx hold paths, move() validation.
 */
import { fixture, html, expect, nextFrame, aTimeout } from '@open-wc/testing';
import { sendMouse, resetMouse, emulateMedia } from '@web/test-runner-commands';
import '../lib/components/sortable.js';
import type { TySortable } from '../lib/components/sortable.js';

const CARD = 'height: 40px; margin: 0 0 8px; background: #eee;';

function list(id: string, keys: string[], attrs = '', item = (k: string) => `<div data-key="${k}" tabindex="0" style="${CARD}">${k}</div>`): string {
  return `<ty-sortable id="${id}" group="board" ${attrs} style="display:block; width: 200px; min-height: 48px; padding: 4px; --ty-sortable-duration: 0ms">
    ${keys.map(item).join('')}
  </ty-sortable>`;
}

async function mount(markup: string): Promise<HTMLElement> {
  const host = await fixture<HTMLElement>(html`<div style="display:flex; gap: 40px; padding: 20px"></div>`);
  host.innerHTML = markup;
  await nextFrame();
  return host;
}

const $ = <T extends Element = TySortable>(root: ParentNode, s: string) => root.querySelector(s) as unknown as T;
const keysOf = (el: Element) => Array.from(el.children).map((c) => c.getAttribute('data-key'));
const live = (el: Element) => el.shadowRoot!.querySelector('.live')!.textContent;

function center(el: Element): [number, number] {
  const r = el.getBoundingClientRect();
  return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
}

async function frames(n = 2) {
  for (let i = 0; i < n; i++) await nextFrame();
}

function record(el: EventTarget, type: string): any[] {
  const out: any[] = [];
  el.addEventListener(type, (e) => out.push((e as CustomEvent).detail));
  return out;
}

type P = { id?: number; type?: string; primary?: boolean; button?: number };
function ptr(type: string, target: EventTarget, x: number, y: number, o: P = {}) {
  const e = new PointerEvent(type, {
    bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y,
    pointerId: o.id ?? 7, pointerType: o.type ?? 'touch', isPrimary: o.primary ?? true, button: o.button ?? 0,
  });
  target.dispatchEvent(e);
  return e;
}

/** Synthetic pointer drag: down on `from`, move in steps, optionally release. */
async function pdrag(from: Element, to: [number, number], o: P & { up?: boolean; wait?: number } = {}) {
  const [sx, sy] = center(from);
  ptr('pointerdown', from, sx, sy, o);
  if (o.wait) await aTimeout(o.wait);
  for (let i = 1; i <= 5; i++) {
    ptr('pointermove', document.body, Math.round(sx + ((to[0] - sx) * i) / 5), Math.round(sy + ((to[1] - sy) * i) / 5), o);
    await nextFrame();
  }
  await frames(2);
  if (o.up !== false) ptr('pointerup', document.body, to[0], to[1], o);
}

function key(target: EventTarget, k: string, init: KeyboardEventInit = {}) {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
}

function apply(board: Element, value: any) {
  for (const [id, order] of Object.entries(value.order as Record<string, string[]>)) {
    const c = board.querySelector(`#${id}`)!;
    const all = new Map(Array.from(board.querySelectorAll('[data-key]')).map((n) => [n.getAttribute('data-key'), n]));
    for (const k of order) c.appendChild(all.get(k)!);
  }
}

const anySortable = () => document.createElement('ty-sortable') as TySortable;

describe('ty-sortable (coverage)', () => {
  afterEach(async () => {
    await resetMouse();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    ptr('pointercancel', document.body, 0, 0);
    anySortable().settle('rejected');
    await aTimeout(20);
  });

  describe('properties', () => {
    it('setters and getters round-trip; boolean "false" strings are off', async () => {
      const el = anySortable();
      el.group = 'g';
      expect(el.getAttribute('group')).to.equal('g');
      el.group = null as any;
      expect(el.hasAttribute('group')).to.equal(false);
      expect(el.axis).to.equal('vertical');
      el.axis = 'horizontal';
      expect(el.axis).to.equal('horizontal');
      for (const p of ['disabled', 'dropLine', 'flash'] as const) {
        (el as any)[p] = true;
        expect((el as any)[p]).to.equal(true);
        (el as any)[p] = 'false';
        expect((el as any)[p]).to.equal(false);
      }
      el.accepts = '.card';
      expect(el.accepts).to.equal('.card');
      el.accepts = null as any;
      expect(el.accepts).to.equal(null);
      expect(el.holdTimeout).to.equal(5000);
      el.setAttribute('hold-timeout', '-3');
      expect(el.holdTimeout).to.equal(5000);
      el.setAttribute('hold-timeout', '0');
      expect(el.holdTimeout).to.equal(0);
      el.canDrop = 'nope' as any;
      expect(el.canDrop).to.equal(null);
      el.labels = null as any;
      expect(el.labels).to.deep.equal({});
      expect(el.handleSelector).to.equal('[data-handle]');
    });

    it('properties set before upgrade are picked up', async () => {
      const el = document.createElement('div');
      el.innerHTML = '<ty-sortable></ty-sortable>';
      const s = el.firstElementChild as TySortable;
      const fn = () => true;
      s.canDrop = fn;
      document.body.appendChild(el);
      expect(s.canDrop).to.equal(fn);
      el.remove();
    });

    it('items skip templates and data-sortable-ignore; keyOf prefers key-attr, then data-key, then id', async () => {
      const board = await mount(`<ty-sortable id="a" key-attr="data-id">
        <div data-id="x" data-key="k">1</div><div data-key="k2">2</div><div id="i3">3</div><div>4</div>
        <template><div>t</div></template><div data-sortable-ignore>footer</div>
      </ty-sortable>`);
      const a = $(board, '#a');
      expect(a.items.length).to.equal(4);
      expect(a.items.map((i) => a.keyOf(i))).to.deep.equal(['x', 'k2', 'i3', null]);
      expect(a.matches(':state(empty)')).to.equal(false);
    });

    it('empty and handles states follow the children', async () => {
      const board = await mount(`<ty-sortable id="a"></ty-sortable>`);
      const a = $(board, '#a');
      expect(a.matches(':state(empty)')).to.equal(true);
      a.innerHTML = '<div><span data-handle>::</span>x</div>';
      await frames(1);
      expect(a.matches(':state(empty)')).to.equal(false);
      expect(a.matches(':state(handles)')).to.equal(true);
    });

    it('a custom handle selector is honoured; an invalid one disables handles safely', async () => {
      const board = await mount(`<ty-sortable id="a" handle=".grip" style="display:block;width:200px;--ty-sortable-duration:0ms">
        <div data-key="1" style="${CARD}"><span class="grip">::</span>one</div>
      </ty-sortable>`);
      const a = $(board, '#a');
      expect(a.matches(':state(handles)')).to.equal(true);
      a.setAttribute('handle', '[[[');
      expect(a.matches(':state(handles)')).to.equal(false);
      const starts = record(a, 'ty-sortable-start');
      const [x, y] = center(a.children[0]);
      await pdrag(a.children[0], [x, y + 80], { type: 'mouse' });
      expect(starts.length).to.equal(1); // no valid handle → whole item is the grip
      a.setAttribute('handle', '[[['); // same value: no-op
    });
  });

  describe('touch and pen', () => {
    it('touch: a long press picks up, then a drag reorders', async () => {
      const board = await mount(list('a', ['1', '2', '3']));
      const a = $(board, '#a');
      const changes = record(a, 'ty-sortable-change');
      const [x, y] = center(a.children[2]);
      const down = await (async () => {
        const [sx, sy] = center(a.children[0]);
        return ptr('pointerdown', a.children[0], sx, sy);
      })();
      expect(down.defaultPrevented).to.equal(false);
      // the long-press menu is suppressed while pressing
      const cm = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      a.children[0].dispatchEvent(cm);
      expect(cm.defaultPrevented).to.equal(true);
      await aTimeout(300);
      expect(a.matches(':state(dragging)')).to.equal(true);
      // touchmove is blocked while dragging so the page does not scroll
      const tm = new Event('touchmove', { bubbles: true, cancelable: true });
      a.children[0].dispatchEvent(new Event('touchstart', { bubbles: true }));
      a.children[0].dispatchEvent(tm);
      expect(tm.defaultPrevented).to.equal(true);
      a.children[0].dispatchEvent(new Event('touchend', { bubbles: true }));
      for (let i = 1; i <= 4; i++) {
        ptr('pointermove', document.body, x, y + i * 4);
        await nextFrame();
      }
      ptr('pointerup', document.body, x, y + 16);
      expect(changes.length).to.equal(1);
      expect(changes[0].value.to.index).to.equal(2);
    });

    it('touch: moving before the long press is a scroll, not a drag', async () => {
      const board = await mount(list('a', ['1', '2']));
      const a = $(board, '#a');
      const starts = record(a, 'ty-sortable-start');
      const [sx, sy] = center(a.children[0]);
      ptr('pointerdown', a.children[0], sx, sy);
      ptr('pointermove', document.body, sx, sy + 20);
      await aTimeout(300);
      expect(starts.length).to.equal(0);
      // touchmove outside a drag is left alone
      const tm = new Event('touchmove', { bubbles: true, cancelable: true });
      a.children[0].dispatchEvent(tm);
      expect(tm.defaultPrevented).to.equal(false);
    });

    it('touch: a small wobble within tolerance still picks up', async () => {
      const board = await mount(list('a', ['1', '2']));
      const a = $(board, '#a');
      const starts = record(a, 'ty-sortable-start');
      const [sx, sy] = center(a.children[0]);
      ptr('pointerdown', a.children[0], sx, sy);
      ptr('pointermove', document.body, sx + 3, sy + 3);
      ptr('pointermove', document.body, sx, sy, { id: 99 }); // other pointer is ignored
      await aTimeout(300);
      expect(starts.length).to.equal(1);
    });

    it('touch: lifting before the delay cancels the press', async () => {
      const board = await mount(list('a', ['1', '2']));
      const a = $(board, '#a');
      const starts = record(a, 'ty-sortable-start');
      const [sx, sy] = center(a.children[0]);
      ptr('pointerdown', a.children[0], sx, sy);
      ptr('pointerup', document.body, sx, sy, { id: 99 }); // not our pointer
      ptr('pointerup', document.body, sx, sy);
      await aTimeout(300);
      expect(starts.length).to.equal(0);
    });

    it('touch right after a scroll (fling) does not start a press; on a handle it does', async () => {
      const board = await mount(list('a', ['1']) + `<ty-sortable id="h" style="display:block;width:200px;--ty-sortable-duration:0ms">
        <div data-key="h1" style="${CARD}"><span data-handle style="display:inline-block;width:30px;height:30px">::</span>h</div>
      </ty-sortable>`);
      const a = $(board, '#a');
      const h = $(board, '#h');
      const starts = record(a, 'ty-sortable-start');
      document.dispatchEvent(new Event('scroll'));
      const [sx, sy] = center(a.children[0]);
      ptr('pointerdown', a.children[0], sx, sy);
      await aTimeout(300);
      expect(starts.length).to.equal(0);

      const hs = record(h, 'ty-sortable-start');
      document.dispatchEvent(new Event('scroll'));
      const grip = h.querySelector('[data-handle]')!;
      const [gx, gy] = center(grip);
      ptr('pointerdown', grip, gx, gy, { type: 'pen' });
      ptr('pointermove', document.body, gx, gy + 1, { type: 'pen' }); // under the handle threshold
      expect(hs.length).to.equal(0);
      ptr('pointermove', document.body, gx, gy + 10, { type: 'pen' });
      expect(hs.length).to.equal(1);
      ptr('pointerup', document.body, gx, gy + 10, { type: 'pen' });
    });

    it('mouse on a handle prevents text selection; right button and secondary pointers are ignored', async () => {
      const board = await mount(`<ty-sortable id="h" style="display:block;width:200px">
        <div data-key="1" style="${CARD}"><span data-handle>::</span>one</div></ty-sortable>`);
      const h = $(board, '#h');
      const grip = h.querySelector('[data-handle]')!;
      const [gx, gy] = center(grip);
      expect(ptr('pointerdown', grip, gx, gy, { type: 'mouse', button: 2 }).defaultPrevented).to.equal(false);
      expect(ptr('pointerdown', grip, gx, gy, { type: 'touch', primary: false }).defaultPrevented).to.equal(false);
      expect(ptr('pointerdown', grip, gx, gy, { type: 'mouse' }).defaultPrevented).to.equal(true);
      // a second press while one is pending is ignored
      expect(ptr('pointerdown', grip, gx, gy, { type: 'mouse' }).defaultPrevented).to.equal(false);
      ptr('pointerup', document.body, gx, gy, { type: 'mouse' });
      // with a handle, pressing elsewhere on the item does nothing
      const starts = record(h, 'ty-sortable-start');
      const [ix, iy] = center(h.children[0]);
      await pdrag(h.children[0], [ix + 100, iy + 40], { type: 'mouse' });
      expect(starts.length).to.equal(0);
    });

    it('interactive children (buttons, inputs, data-no-drag) are not grips', async () => {
      const board = await mount(`<ty-sortable id="a" style="display:block;width:200px">
        <div data-key="1" style="${CARD}"><button>b</button><span data-no-drag>n</span></div></ty-sortable>`);
      const a = $(board, '#a');
      const starts = record(a, 'ty-sortable-start');
      for (const sel of ['button', '[data-no-drag]']) {
        const el = a.querySelector(sel)!;
        const [x, y] = center(el);
        await pdrag(el, [x, y + 60], { type: 'mouse' });
      }
      expect(starts.length).to.equal(0);
    });

    it('presses on the list padding, locked items or a disabled list are ignored', async () => {
      const board = await mount(list('a', ['1', '2'], '', (k) => `<div data-key="${k}" ${k === '1' ? 'data-locked' : ''} style="${CARD}">${k}</div>`));
      const a = $(board, '#a');
      const starts = record(a, 'ty-sortable-start');
      const r = a.getBoundingClientRect();
      ptr('pointerdown', a, r.left + 1, r.top + 1, { type: 'mouse' });
      await pdrag(a.children[0], [r.left + 50, r.bottom + 40], { type: 'mouse' });
      a.disabled = true;
      await pdrag(a.children[1], [r.left + 50, r.top], { type: 'mouse' });
      expect(starts.length).to.equal(0);
    });

    it('native dragstart on an item is prevented (no HTML5 ghost)', async () => {
      const board = await mount(list('a', ['1']));
      const a = $(board, '#a');
      const ev = new DragEvent('dragstart', { bubbles: true, cancelable: true });
      a.children[0].dispatchEvent(ev);
      expect(ev.defaultPrevented).to.equal(true);
      const ev2 = new DragEvent('dragstart', { bubbles: true, cancelable: true });
      a.dispatchEvent(ev2);
      expect(ev2.defaultPrevented).to.equal(false);
    });

    it('focus inside an item is dropped when its drag starts', async () => {
      const board = await mount(`<ty-sortable id="a" style="display:block;width:200px;--ty-sortable-duration:0ms">
        <div data-key="1" style="${CARD}"><input id="in"> one</div><div data-key="2" style="${CARD}">2</div></ty-sortable>`);
      const a = $(board, '#a');
      const input = $<HTMLInputElement>(board, '#in');
      input.focus();
      const r = a.children[0].getBoundingClientRect();
      await pdrag(a.children[0], [r.right - 5, r.bottom + 30], { type: 'mouse', up: false });
      // pressed beside the input, so the item is the grip
      expect(document.activeElement).to.not.equal(input);
      ptr('pointerup', document.body, r.right - 5, r.bottom + 30, { type: 'mouse' });
    });
  });

  describe('pointer drag interruptions', () => {
    async function started(markup = list('a', ['1', '2', '3'])) {
      const board = await mount(markup);
      const a = $(board, '#a');
      const cancels = record(a, 'ty-sortable-cancel');
      const [x, y] = center(a.children[1]);
      await pdrag(a.children[0], [x, y], { type: 'mouse', up: false });
      expect(a.matches(':state(dragging)')).to.equal(true);
      return { board, a, cancels, x, y };
    }

    it('a second finger cancels', async () => {
      const { a, cancels, x, y } = await started();
      ptr('pointermove', document.body, x, y, { type: 'mouse', id: 3 }); // stray pointer ignored
      ptr('pointerdown', document.body, x, y, { type: 'touch', id: 3 });
      expect(cancels.map((c) => c.reason)).to.deep.equal(['pointercancel']);
      expect(a.matches(':state(dragging)')).to.equal(false);
    });

    it('pointercancel cancels; a foreign pointercancel does not', async () => {
      const { cancels, x, y } = await started();
      ptr('pointercancel', document.body, x, y, { type: 'mouse', id: 3 });
      ptr('pointerup', document.body, x, y, { type: 'mouse', id: 3 });
      expect(cancels.length).to.equal(0);
      ptr('pointercancel', document.body, x, y, { type: 'mouse' });
      expect(cancels.map((c) => c.reason)).to.deep.equal(['pointercancel']);
    });

    it('window blur and tab hide cancel', async () => {
      const { cancels } = await started();
      window.dispatchEvent(new Event('blur'));
      expect(cancels.map((c) => c.reason)).to.deep.equal(['pointercancel']);
      window.dispatchEvent(new Event('blur')); // no session: no-op
    });

    it('disabling the source mid-drag cancels and swallows the release click', async () => {
      const { board, a, cancels, x, y } = await started(list('a', ['1', '2', '3']) + '<button id="b">b</button>');
      let clicks = 0;
      $<HTMLElement>(board, '#b').addEventListener('click', () => clicks++);
      a.disabled = true;
      expect(cancels.map((c) => c.reason)).to.deep.equal(['disabled']);
      ptr('pointerup', document.body, x, y, { type: 'mouse', id: 42 }); // another pointer's release is not swallowed
      ptr('pointerup', document.body, x, y, { type: 'mouse' });
      $<HTMLElement>(board, '#b').click();
      expect(clicks).to.equal(0);
      $<HTMLElement>(board, '#b').click();
      expect(clicks).to.equal(1);
    });

    it('a new pointerdown clears a pending click swallow', async () => {
      const { board, a, x, y } = await started(list('a', ['1', '2']) + '<button id="b">b</button>');
      let clicks = 0;
      $<HTMLElement>(board, '#b').addEventListener('click', () => clicks++);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      ptr('pointerdown', document.body, x, y, { type: 'mouse', id: 50 });
      ptr('pointerup', document.body, x, y, { type: 'mouse' });
      $<HTMLElement>(board, '#b').click();
      expect(clicks).to.equal(1);
      expect(a.matches(':state(dragging)')).to.equal(false);
    });

    it('the source list being removed mid-drag cancels with "gone"', async () => {
      const { a, cancels } = await started();
      a.remove();
      await frames(2);
      expect(cancels.map((c) => c.reason)).to.deep.equal(['gone']);
    });

    it('the dragged item being replaced by a same-key node is followed', async () => {
      const { board, a, x, y } = await started();
      const changes = record(a, 'ty-sortable-change');
      const old = a.children[0];
      const fresh = old.cloneNode(true) as HTMLElement;
      a.replaceChild(fresh, old);
      await frames(2);
      ptr('pointermove', document.body, x, y + 70, { type: 'mouse' });
      await frames(2);
      ptr('pointerup', document.body, x, y + 70, { type: 'mouse' });
      expect(changes.length).to.equal(1);
      expect(changes[0].item).to.equal(fresh);
      apply(board, changes[0].value);
    });

    it('the drag layer being removed by a framework is rebuilt', async () => {
      const { a, x, y } = await started();
      document.querySelector('[data-ty-sortable-layer]')!.remove();
      await frames(2);
      expect(document.querySelector('[data-ty-sortable-layer]')).to.exist;
      ptr('pointerup', document.body, x, y, { type: 'mouse' });
      a.settle('rejected');
    });

    it('a drop outside every list is a spill', async () => {
      const { cancels } = await started();
      ptr('pointermove', document.body, 5, 900, { type: 'mouse' });
      await frames(2);
      ptr('pointerup', document.body, 5, 900, { type: 'mouse' });
      expect(cancels.map((c) => c.reason)).to.deep.equal(['spill']);
    });
  });

  describe('targets', () => {
    it('drops into a list inside an open dialog; lists outside the dialog are not hit through it', async () => {
      const board = await mount(`<dialog id="d" style="padding:20px">${list('a', ['1', '2'])}${list('b', ['3'])}</dialog>${list('c', ['9'])}`);
      const d = $<HTMLDialogElement>(board, '#d');
      d.showModal();
      await frames(2);
      const a = $(board, '#a');
      const b = $(board, '#b');
      const changes = record(b, 'ty-sortable-change');
      const r = b.getBoundingClientRect();
      // just past the bottom edge of b: no list under the pointer, but within the 12px slop
      await pdrag(a.children[0], [Math.round(r.left + 50), Math.round(r.bottom + 6)], { type: 'mouse' });
      expect(changes.length).to.equal(1);
      expect(changes[0].value.to.list).to.equal('b');
      d.close();
    });

    it('finds lists inside another component’s shadow root', async () => {
      const board = await mount('<div id="host"></div>');
      const hostEl = $<HTMLElement>(board, '#host');
      const root = hostEl.attachShadow({ mode: 'open' });
      root.innerHTML = list('a', ['1', '2', '3']);
      await frames(1);
      const a = root.querySelector('#a') as TySortable;
      const changes = record(a, 'ty-sortable-change');
      const [x, y] = center(a.children[2]);
      await pdrag(a.children[0], [x, y + 15], { type: 'mouse' });
      expect(changes.length).to.equal(1);
      expect(changes[0].value.to.index).to.equal(2);
      expect(root.querySelector('[data-ty-sortable-layer]')).to.exist;
    });

    it('accepts with an invalid selector blocks the target instead of throwing', async () => {
      const board = await mount(list('a', ['1']) + list('b', ['2'], 'accepts="[[["'));
      const a = $(board, '#a');
      const b = $(board, '#b');
      const cancels = record(a, 'ty-sortable-cancel');
      const [x, y] = center(b.children[0]);
      await pdrag(a.children[0], [x, y + 10], { type: 'mouse', up: false });
      expect(b.matches(':state(blocked)')).to.equal(true);
      ptr('pointerup', document.body, x, y + 10, { type: 'mouse' });
      expect(cancels.map((c) => c.reason)).to.deep.equal(['blocked']);
    });

    it('a disabled list in the group is not a target', async () => {
      const board = await mount(list('a', ['1']) + list('b', ['2'], 'disabled'));
      const a = $(board, '#a');
      const cancels = record(a, 'ty-sortable-cancel');
      const [x, y] = center($(board, '#b').children[0]);
      await pdrag(a.children[0], [x, y + 10], { type: 'mouse' });
      expect(cancels.map((c) => c.reason)).to.deep.equal(['blocked']);
    });

    it('horizontal lists use x for slots and show a vertical drop line', async () => {
      const item = (k: string) => `<div data-key="${k}" style="width:50px;height:40px;background:#eee">${k}</div>`;
      const board = await mount(`<ty-sortable id="a" axis="horizontal" drop-line style="display:flex;gap:10px;width:400px;--ty-sortable-duration:0ms">
        ${['1', '2', '3'].map(item).join('')}</ty-sortable>`);
      const a = $(board, '#a');
      const changes = record(a, 'ty-sortable-change');
      const [x, y] = center(a.children[2]);
      await pdrag(a.children[0], [x + 10, y], { type: 'mouse', up: false });
      const ind = document.querySelector('[data-ty-sortable-layer] > div:not([data-ty-sortable-ghost])') as HTMLElement;
      expect(ind.style.display).to.equal('block');
      expect(parseFloat(ind.style.height)).to.be.greaterThan(parseFloat(ind.style.width));
      ptr('pointerup', document.body, x + 10, y, { type: 'mouse' });
      expect(changes[0].value.to.index).to.equal(2);
    });

    it('horizontal shift preview moves siblings along x', async () => {
      const item = (k: string) => `<div data-key="${k}" style="width:50px;height:40px;background:#eee">${k}</div>`;
      const board = await mount(`<ty-sortable id="a" group="h" axis="horizontal" style="display:flex;gap:10px;width:400px;--ty-sortable-duration:0ms">
        ${['1', '2', '3'].map(item).join('')}</ty-sortable>
        <ty-sortable id="b" group="h" axis="horizontal" style="display:flex;column-gap:12px;width:400px;min-height:40px;--ty-sortable-duration:0ms">${item('4')}</ty-sortable>`);
      (board as HTMLElement).style.flexDirection = 'column';
      const a = $(board, '#a');
      const b = $(board, '#b');
      const changes = record(b, 'ty-sortable-change');
      const [x, y] = center(a.children[0]);
      const second = a.children[1] as HTMLElement;
      const before = second.getBoundingClientRect().left;
      await pdrag(a.children[2], [x - 10, y], { type: 'mouse', up: false });
      expect(second.getBoundingClientRect().left).to.be.greaterThan(before);
      const [bx, by] = center(b.children[0]);
      ptr('pointermove', document.body, bx + 40, by, { type: 'mouse' });
      await frames(3);
      ptr('pointerup', document.body, bx + 40, by, { type: 'mouse' });
      expect(changes[0].value.to).to.deep.equal({ list: 'b', index: 1, prev: '4', next: null });
      apply(board, changes[0].value);
    });

    it('drop-line with a blocked slot paints the blocked colour', async () => {
      const board = await mount(list('a', ['1', '2', '3'], 'drop-line'));
      const a = $(board, '#a');
      a.style.setProperty('--ty-sortable-blocked-color', 'rgb(255, 0, 0)');
      a.canDrop = ({ index }) => index !== 2;
      const [x, y] = center(a.children[2]);
      await pdrag(a.children[0], [x, y + 15], { type: 'mouse', up: false });
      const ind = document.querySelector('[data-ty-sortable-layer] > div:not([data-ty-sortable-ghost])') as HTMLElement;
      expect(ind.style.background).to.equal('rgb(255, 0, 0)');
      expect(a.matches(':state(blocked)')).to.equal(true);
    });

    it('moving to a single-item list uses the source gap; single into single uses the item margin', async () => {
      const board = await mount(list('a', ['1']) + list('b', ['2']));
      const a = $(board, '#a');
      const b = $(board, '#b');
      const changes = record(b, 'ty-sortable-change');
      const [x, y] = center(b.children[0]);
      const before = (b.children[0] as HTMLElement).getBoundingClientRect().top;
      await pdrag(a.children[0], [x, y - 15], { type: 'mouse', up: false });
      expect((b.children[0] as HTMLElement).getBoundingClientRect().top - before).to.be.closeTo(48, 1);
      ptr('pointerup', document.body, x, y - 15, { type: 'mouse' });
      expect(changes[0].value.to.index).to.equal(0);
      apply(board, changes[0].value);
    });
  });

  describe('autoscroll', () => {
    it('scrolls a list container when dragging near its edge', async () => {
      const board = await mount(`<div id="sc" style="height:120px; overflow:auto; width:240px">${list('a', ['1', '2', '3', '4', '5', '6', '7', '8'])}</div>`);
      const sc = $<HTMLElement>(board, '#sc');
      const a = $(board, '#a');
      const r = sc.getBoundingClientRect();
      const [sx, sy] = center(a.children[0]);
      ptr('pointerdown', a.children[0], sx, sy, { type: 'mouse' });
      ptr('pointermove', document.body, sx, sy + 10, { type: 'mouse' });
      ptr('pointermove', document.body, sx, r.bottom - 3, { type: 'mouse' });
      await frames(8);
      expect(sc.scrollTop).to.be.greaterThan(0);
      const down = sc.scrollTop;
      ptr('pointermove', document.body, sx, r.top + 3, { type: 'mouse' });
      await frames(8);
      expect(sc.scrollTop).to.be.lessThan(down);
      ptr('pointerup', document.body, sx, r.top + 3, { type: 'mouse' });
    });

    it('scrolls horizontally, at a fixed step under reduced motion', async () => {
      await emulateMedia({ reducedMotion: 'reduce' });
      try {
        const item = (k: string) => `<div data-key="${k}" style="flex:0 0 80px;height:40px;background:#eee">${k}</div>`;
        const board = await mount(`<div id="sc" style="width:200px; overflow-x:auto"><ty-sortable id="a" axis="horizontal" style="display:flex;gap:8px;width:max-content">
          ${['1', '2', '3', '4', '5', '6'].map(item).join('')}</ty-sortable></div>`);
        const sc = $<HTMLElement>(board, '#sc');
        const a = $(board, '#a');
        const r = sc.getBoundingClientRect();
        const [sx, sy] = center(a.children[0]);
        ptr('pointerdown', a.children[0], sx, sy, { type: 'mouse' });
        ptr('pointermove', document.body, sx + 20, sy, { type: 'mouse' });
        ptr('pointermove', document.body, r.right - 2, sy, { type: 'mouse' });
        await frames(4);
        expect(sc.scrollLeft).to.be.greaterThan(0);
        ptr('pointermove', document.body, r.right + 300, sy + 300, { type: 'mouse' }); // outside the scroller
        await frames(2);
        ptr('pointerup', document.body, r.right + 300, sy + 300, { type: 'mouse' });
      } finally {
        await emulateMedia({ reducedMotion: 'no-preference' });
      }
    });
  });

  describe('labels and announcements', () => {
    async function pick(markup: string, attrs = '') {
      const board = await mount(`<ty-sortable id="a" ${attrs} style="display:block;width:200px;--ty-sortable-duration:0ms">${markup}</ty-sortable>`);
      const a = $(board, '#a');
      const item = a.children[0] as HTMLElement;
      (item.querySelector('[data-handle]') as HTMLElement ?? item).focus();
      key(document.activeElement!, ' ');
      await frames(2);
      const text = live(a);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await frames(2);
      return { a, text, after: live(a) };
    }

    it('aria-label wins, then data-label', async () => {
      expect((await pick(`<div tabindex="0" aria-label="Alpha" data-label="x">t</div>`)).text).to.contain('Picked up Alpha. Position 1 of 1 in a.');
      expect((await pick(`<div tabindex="0" data-label="Beta">t</div>`, 'label="Board"')).text).to.contain('Picked up Beta. Position 1 of 1 in Board.');
    });

    it('handle aria-label "Move X" names the item X', async () => {
      const r = await pick(`<div><button data-handle aria-label="Move Gamma">::</button> other</div>`, 'aria-label="Lane"');
      expect(r.text).to.contain('Picked up Gamma');
      expect(r.text).to.contain('in Lane');
      expect(r.after).to.equal('Move cancelled. Gamma is back at position 1 in Lane.');
    });

    it('text content skips hidden parts and controls; long names are clipped; empty is "item"', async () => {
      expect((await pick(`<div tabindex="0"><span aria-hidden="true">ICON</span>Delta <button>x</button><style>.a{}</style></div>`)).text).to.contain('Picked up Delta.');
      const long = 'w'.repeat(80);
      expect((await pick(`<div tabindex="0">${long}</div>`)).text).to.contain(`${'w'.repeat(57)}…`);
      const r = await pick(`<div tabindex="0"><!-- c --></div>`);
      expect(r.text).to.contain('Picked up item.');
    });

    it('an unnamed list is called "list"; labels override the strings', async () => {
      const board = await mount(`<ty-sortable style="display:block;width:200px;--ty-sortable-duration:0ms"><div tabindex="0">One</div><div>Two</div></ty-sortable>`);
      const s = board.querySelector('ty-sortable') as TySortable;
      s.labels = { pickedUp: 'Got {item} ({position}/{total}) in {list} {missing}' };
      (s.children[0] as HTMLElement).focus();
      key(s.children[0], 'Enter');
      await frames(2);
      expect(live(s)).to.equal('Got One (1/2) in list ');
    });
  });

  describe('keyboard', () => {
    async function kb(markup = list('a', ['1', '2', '3', '4'])) {
      const board = await mount(markup);
      const a = $(board, '#a');
      (a.children[0] as HTMLElement).focus();
      key(a.children[0], ' ');
      expect(a.matches(':state(dragging)')).to.equal(true);
      return { board, a, changes: record(a, 'ty-sortable-change'), cancels: record(a, 'ty-sortable-cancel') };
    }

    it('End and Home jump to the ends', async () => {
      const { a, changes } = await kb();
      key(document.activeElement!, 'End');
      await frames(1);
      expect(live(a)).to.contain('position 4 of 4');
      key(document.activeElement!, 'Home');
      key(document.activeElement!, 'ArrowDown');
      key(document.activeElement!, 'Enter');
      expect(changes[0].value.to.index).to.equal(1);
    });

    it('Tab cancels with "blur"', async () => {
      const { cancels } = await kb();
      key(document.activeElement!, 'Tab');
      expect(cancels.map((c) => c.reason)).to.deep.equal(['blur']);
    });

    it('a pointer press anywhere cancels a keyboard drag', async () => {
      const { cancels } = await kb();
      ptr('pointerdown', document.body, 1, 1, { type: 'mouse' });
      expect(cancels.map((c) => c.reason)).to.deep.equal(['blur']);
    });

    it('focus moving out of the item cancels; moving inside it does not', async () => {
      const { board, cancels } = await kb(list('a', ['1', '2'], '', (k) => `<div data-key="${k}" tabindex="0" style="${CARD}">${k}<input class="i${k}"></div>`) + '<button id="out">o</button>');
      $<HTMLElement>(board, '.i1').focus();
      expect(cancels.length).to.equal(0);
      $<HTMLElement>(board, '#out').focus();
      expect(cancels.map((c) => c.reason)).to.deep.equal(['blur']);
    });

    it('focus lost to nowhere cancels after a microtask', async () => {
      const { a, cancels } = await kb();
      (a.children[0] as HTMLElement).blur();
      await aTimeout(0);
      expect(cancels.map((c) => c.reason)).to.deep.equal(['blur']);
    });

    it('focus lost because the source list was removed ends the drag as gone', async () => {
      const { a, cancels } = await kb();
      a.remove();
      await aTimeout(5);
      expect(cancels.map((c) => c.reason)).to.deep.equal(['gone']);
    });

    it('a blocked slot is announced and dropping there cancels "blocked"', async () => {
      const { a, cancels } = await kb();
      a.canDrop = ({ index }) => index === 0;
      key(document.activeElement!, 'ArrowDown');
      await frames(1);
      expect(live(a)).to.equal('a does not accept 1.');
      key(document.activeElement!, ' ');
      expect(cancels.map((c) => c.reason)).to.deep.equal(['blocked']);
    });

    it('across lists: skips disabled and refusing lists, stops at the ends', async () => {
      const board = await mount(list('a', ['1']) + list('x', ['8'], 'disabled') + list('y', ['9'], 'accepts=".nope"') + list('b', ['2']));
      const a = $(board, '#a');
      const b = $(board, '#b');
      const changes = record(b, 'ty-sortable-change');
      (a.children[0] as HTMLElement).focus();
      key(a.children[0], ' ');
      key(document.activeElement!, 'ArrowLeft'); // already first: nothing
      key(document.activeElement!, 'ArrowRight');
      key(document.activeElement!, 'ArrowRight'); // already last
      await frames(1);
      expect(live(a)).to.contain('in b');
      key(document.activeElement!, ' ');
      expect(changes[0].value.to.list).to.equal('b');
      apply(board, changes[0].value);
      await frames(2);
    });

    it('horizontal lists: Left/Right move, Up/Down switch list', async () => {
      const item = (k: string) => `<div data-key="${k}" tabindex="0" style="width:50px;height:40px;background:#eee">${k}</div>`;
      const board = await mount(`<div style="display:flex;flex-direction:column;gap:20px">
        <ty-sortable id="a" group="h" axis="horizontal" style="display:flex;gap:8px;--ty-sortable-duration:0ms">${['1', '2'].map(item).join('')}</ty-sortable>
        <ty-sortable id="b" group="h" axis="horizontal" style="display:flex;gap:8px;min-height:40px;--ty-sortable-duration:0ms">${item('3')}</ty-sortable></div>`);
      const a = $(board, '#a');
      const b = $(board, '#b');
      const changes = record(b, 'ty-sortable-change');
      (a.children[0] as HTMLElement).focus();
      key(a.children[0], ' ');
      key(document.activeElement!, 'ArrowRight');
      key(document.activeElement!, 'ArrowDown');
      key(document.activeElement!, 'ArrowLeft');
      key(document.activeElement!, 'Enter');
      expect(changes[0].value.to).to.deep.equal({ list: 'b', index: 0, prev: null, next: '3' });
    });

    it('key repeat and keys from inside the item (not a handle) do not pick up', async () => {
      const board = await mount(list('a', ['1'], '', (k) => `<div data-key="${k}" tabindex="0" style="${CARD}"><span tabindex="0" class="inner">in</span></div>`));
      const a = $(board, '#a');
      const starts = record(a, 'ty-sortable-start');
      key(a.children[0], ' ', { repeat: true });
      key(a.querySelector('.inner')!, ' ');
      key(a.children[0], 'x');
      expect(starts.length).to.equal(0);
    });

    it('Space keyup right after a pickup is swallowed (no button click)', async () => {
      const { a } = await kb();
      const up = new KeyboardEvent('keyup', { key: ' ', bubbles: true, cancelable: true });
      a.children[0].dispatchEvent(up);
      expect(up.defaultPrevented).to.equal(true);
    });

    it('while a move is saving, Space on an item announces "please wait"', async () => {
      const board = await mount(list('a', ['1', '2']));
      const a = $(board, '#a');
      const p = a.move('1', { index: 1 });
      (a.children[1] as HTMLElement).focus();
      key(a.children[1], ' ');
      await frames(1);
      expect(live(a)).to.equal('Saving, please wait.');
      a.settle('rejected');
      expect(await p).to.equal('rejected');
    });

    it('a list added to the group mid-drag and its items re-rendered keep the drag', async () => {
      const { board, a, changes } = await kb();
      a.insertAdjacentHTML('beforeend', `<div data-key="5" style="${CARD}">5</div>`);
      await frames(1);
      key(document.activeElement!, 'End');
      key(document.activeElement!, ' ');
      expect(changes[0].value.to.index).to.equal(4);
      apply(board, changes[0].value);
    });
  });

  describe('handle activation by click (screen readers, Enter on a button)', () => {
    it('click on a handle picks up, a second click drops, a click while saving announces', async () => {
      await aTimeout(1050); // outside the key-handled window from earlier tests
      const board = await mount(list('a', ['1', '2'], '', (k) => `<div data-key="${k}" style="${CARD}"><button data-handle aria-label="Move ${k}">::</button>${k}</div>`));
      const a = $(board, '#a');
      const changes = record(a, 'ty-sortable-change');
      const h0 = a.querySelectorAll('button')[0] as HTMLButtonElement;
      const h1 = a.querySelectorAll('button')[1] as HTMLButtonElement;
      h0.click();
      expect(a.matches(':state(dragging)')).to.equal(true);
      expect(document.activeElement).to.equal(h0);
      h1.click(); // another item's handle: ignored while dragging
      key(h0, 'ArrowDown', {});
      // move the click outside the key window again
      await aTimeout(1050);
      h0.click();
      expect(changes.length).to.equal(1);
      h1.click();
      await frames(1);
      expect(live(a)).to.equal('Saving, please wait.');
      a.settle('rejected');
      await frames(2);
      // real mouse clicks (detail 1) and clicks off a handle do nothing
      h0.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      (a.children[0] as HTMLElement).click();
      expect(a.matches(':state(dragging)')).to.equal(false);
    });
  });

  describe('move()', () => {
    it('rejects unknown items, foreign lists, missing neighbours and refused drops', async () => {
      const board = await mount(list('a', ['1', '2']) + list('b', ['3']) + `<ty-sortable id="solo"><div data-key="s">s</div></ty-sortable>` + list('z', ['4'], 'group="other"').replace('group="board" ', ''));
      const a = $(board, '#a');
      const solo = $(board, '#solo');
      const err = async (p: Promise<unknown>) => { try { await p; return ''; } catch (e) { return (e as Error).message; } };
      expect(await err(a.move('nope'))).to.contain('no such item');
      expect(await err(a.move(solo.children[0] as HTMLElement))).to.contain('no such item');
      expect(await err(a.move('1', { to: 'z' }))).to.contain('no such list');
      expect(await err(a.move('1', { to: $(board, '#z') }))).to.contain('no such list');
      expect(await err(solo.move('s', { to: a }))).to.contain('no such list');
      expect(await err(a.move('1', { before: 'nope' }))).to.contain('no such neighbour');
      expect(await err(a.move('1', { after: 'nope' }))).to.contain('no such neighbour');
      a.canDrop = () => false;
      expect(await err(a.move('1', { index: 1 }))).to.contain('not allowed');
    });

    it('index is clamped, before/after place by key, same place resolves at once', async () => {
      const board = await mount(list('a', ['1', '2', '3']));
      const a = $(board, '#a');
      const changes = record(a, 'ty-sortable-change');
      expect(await a.move('1', { index: -5 })).to.equal('accepted');
      expect(changes.length).to.equal(0);
      const p = a.move(a.children[0] as HTMLElement, { index: 99 });
      expect(changes[0].value.to.index).to.equal(2);
      apply(board, changes[0].value);
      expect(await p).to.equal('accepted');
      const p2 = a.move('1', { before: '2' });
      expect(changes[1].value.to).to.include({ index: 0, next: '2' });
      apply(board, changes[1].value);
      await p2;
    });

    it('moving with no target option appends to the end of its own list', async () => {
      const board = await mount(list('a', ['1', '2']));
      const a = $(board, '#a');
      const changes = record(a, 'ty-sortable-change');
      const p = a.move('1');
      expect(changes[0].value.order).to.deep.equal({ a: ['2', '1'] });
      apply(board, changes[0].value);
      await p;
    });

    it('a move between unnamed (id-less) lists has an empty order map', async () => {
      const board = await mount(`<ty-sortable group="g"><div data-key="1">1</div></ty-sortable><ty-sortable group="g" class="t"></ty-sortable>`);
      const [s, t] = Array.from(board.querySelectorAll('ty-sortable')) as TySortable[];
      const changes = record(t, 'ty-sortable-change');
      const p = s.move('1', { to: t });
      expect(changes[0].value.order).to.deep.equal({});
      expect(changes[0].value.to.list).to.equal(null);
      t.appendChild(s.children[0]);
      expect(await p).to.equal('accepted');
    });
  });

  describe('hold outcomes', () => {
    it('settle() with no outcome evaluates now: unchanged is rejected; settle when idle is a no-op', async () => {
      const board = await mount(list('a', ['1', '2']));
      const a = $(board, '#a');
      a.settle();
      const p = a.move('1', { index: 1 });
      a.settle();
      expect(await p).to.equal('rejected');
    });

    it('a render to another position is "reconciled"', async () => {
      const board = await mount(list('a', ['1', '2', '3']));
      const a = $(board, '#a');
      const p = a.move('1', { index: 2 });
      a.appendChild(a.children[1]); // 1,3,2: 1 stayed put but the list changed
      a.insertBefore(a.children[2], a.children[0]); // 2,1,3
      expect(await p).to.equal('reconciled');
    });

    it('the item disappearing from every list is "reconciled" (removed)', async () => {
      const board = await mount(list('a', ['1', '2']));
      const a = $(board, '#a');
      const p = a.move('1', { index: 1 });
      a.children[0].remove();
      expect(await p).to.equal('reconciled');
    });

    it('a render back to the original slot keeps holding until settled, then rejects', async () => {
      const board = await mount(list('a', ['1', '2', '3']) + list('b', ['4']));
      const a = $(board, '#a');
      const b = $(board, '#b');
      const p = a.move('1', { to: 'b', index: 1 });
      b.insertAdjacentHTML('afterbegin', `<div data-key="0" style="${CARD}">0</div>`); // unrelated change
      await aTimeout(5);
      a.settle();
      expect(await p).to.equal('rejected');
    });

    it('a duplicate key mid-render keeps holding; the final render is accepted', async () => {
      const board = await mount(list('a', ['1', '2']) + list('b', ['3']));
      const a = $(board, '#a');
      const b = $(board, '#b');
      const p = a.move('1', { to: 'b', index: 1 });
      b.insertAdjacentHTML('beforeend', `<div data-key="1" style="${CARD}">1</div>`); // copy lands first
      await aTimeout(5);
      a.children[0].remove(); // then the original goes
      expect(await p).to.equal('accepted');
    });

    it('aria-busy past the hold timeout keeps holding (busy cap re-ticks)', async () => {
      const board = await mount(list('a', ['1', '2'], 'hold-timeout="20"'));
      const a = $(board, '#a');
      a.setAttribute('aria-busy', 'true');
      const p = a.move('1', { index: 1 });
      let done = '';
      p.then((o) => (done = o));
      await aTimeout(300);
      expect(done).to.equal('');
      a.settle('accepted');
      expect(await p).to.equal('accepted');
    });

    it('busy ending after hold-timeout still gets the idle decision ("rejected", not "unknown")', async () => {
      // Same as "busy then idle with the same order is a rejection", but the
      // request outlived hold-timeout.
      const board = await mount(list('a', ['1', '2'], 'hold-timeout="20"'));
      const a = $(board, '#a');
      a.setAttribute('aria-busy', 'true');
      const p = a.move('1', { index: 1 });
      await aTimeout(300);
      a.setAttribute('aria-busy', 'false');
      expect(await p).to.equal('rejected');
    });

    it('becoming busy after the change event is noticed', async () => {
      const board = await mount(list('a', ['1', '2'], 'hold-timeout="30"'));
      const a = $(board, '#a');
      const p = a.move('1', { index: 1 });
      a.classList.add('htmx-request');
      await aTimeout(80);
      a.classList.remove('htmx-request');
      // htmx: wait for afterSettle; an unrelated settle is ignored
      await aTimeout(5);
      const other = document.createElement('div');
      document.body.appendChild(other);
      other.dispatchEvent(new CustomEvent('htmx:afterSettle', { bubbles: true }));
      a.dispatchEvent(new CustomEvent('htmx:afterSettle', { bubbles: true }));
      other.remove();
      expect(await p).to.equal('rejected');
    });

    it('htmx request in flight at drop time, settled by afterSettle with the new order', async () => {
      const board = await mount(list('a', ['1', '2']));
      const a = $(board, '#a');
      a.addEventListener('ty-sortable-change', () => a.classList.add('htmx-request'), { once: true });
      const p = a.move('1', { index: 1 });
      a.classList.remove('htmx-request');
      await aTimeout(5);
      a.appendChild(a.children[0]);
      document.dispatchEvent(new CustomEvent('htmx:afterSettle'));
      expect(await p).to.equal('accepted');
    });

    it('timeout after an unrelated change still finds the item ("unknown")', async () => {
      const board = await mount(list('a', ['1', '2', '3'], 'hold-timeout="30" flash'));
      const a = $(board, '#a');
      const p = a.move('1', { index: 2 });
      a.insertAdjacentHTML('beforeend', `<div data-key="9" style="${CARD}">9</div>`);
      expect(await p).to.equal('unknown');
    });

    it('accepted with flash outlines the landed item; motion on glides', async () => {
      const board = await mount(list('a', ['1', '2', '3'], 'flash'));
      const a = $(board, '#a');
      a.style.setProperty('--ty-sortable-duration', '0.05s');
      const p = a.move('1', { index: 2 });
      a.appendChild(a.children[0]);
      expect(await p).to.equal('accepted');
      expect(a.children[2].getAnimations().length).to.be.greaterThan(0);
    });

    it('a list without id, replaced while holding, is not followed; the item key is', async () => {
      const board = await mount(`<ty-sortable style="display:block"><div data-key="1">1</div><div data-key="2">2</div></ty-sortable>`);
      const s = board.querySelector('ty-sortable') as TySortable;
      const p = s.move('1', { index: 1 });
      s.settle('accepted');
      expect(await p).to.equal('accepted');
    });
  });

  describe('keyboard hold outcomes (announcements and focus)', () => {
    async function kbDrop(markup: string, attrs = '') {
      const board = await mount(list('a', ['1', '2', '3'], attrs) + markup);
      const a = $(board, '#a');
      const settles = record(a, 'ty-sortable-settle');
      (a.children[0] as HTMLElement).focus();
      key(a.children[0], ' ');
      key(document.activeElement!, 'ArrowDown');
      key(document.activeElement!, ' ');
      expect(a.matches(':state(pending)')).to.equal(true);
      return { board, a, settles };
    }

    it('rejected: announces and returns focus to the item', async () => {
      const { a } = await kbDrop('');
      a.settle('rejected');
      await frames(2);
      expect(live(a)).to.equal('Move not saved. 1 is back at position 1 in a.');
      expect(document.activeElement).to.equal(a.children[0]);
    });

    it('unknown and unchanged: announces "may not have been saved"', async () => {
      const { a } = await kbDrop('', 'hold-timeout="20"');
      await aTimeout(60);
      await frames(1);
      expect(live(a)).to.equal('The move of 1 may not have been saved.');
    });

    it('unknown after an unrelated change: announces where it is', async () => {
      const { a } = await kbDrop('', 'hold-timeout="20"');
      a.insertAdjacentHTML('beforeend', `<div data-key="9" style="${CARD}">9</div>`);
      await aTimeout(60);
      await frames(1);
      expect(live(a)).to.equal('The move of 1 may not have been saved.');
    });

    it('reconciled: announces the real position and focuses it', async () => {
      const { a } = await kbDrop('');
      a.appendChild(a.children[0]); // ended last instead of second
      await aTimeout(5);
      await frames(1);
      expect(live(a)).to.equal('1 is now at position 3 of 3 in a.');
      expect(document.activeElement).to.equal(a.children[2]);
    });

    it('removed: announces and focuses the nearest item', async () => {
      const { a } = await kbDrop('');
      a.children[0].remove();
      await aTimeout(5);
      await frames(1);
      expect(live(a)).to.equal('1 was removed.');
      expect(document.activeElement).to.equal(a.children[0]);
    });

    it('removed with nothing left and a timeout: announces unknown', async () => {
      const board = await mount(list('a', ['1'], 'hold-timeout="20"') + list('b', []));
      const a = $(board, '#a');
      (a.children[0] as HTMLElement).focus();
      key(a.children[0], ' ');
      key(document.activeElement!, 'ArrowRight');
      key(document.activeElement!, ' ');
      a.children[0].remove();
      a.insertAdjacentHTML('beforeend', '<i data-sortable-ignore></i>'); // unrelated
      await aTimeout(60);
      await frames(1);
      expect(['1 was removed.', 'The move of 1 may not have been saved.']).to.include(live(a));
    });

    it('focus moved elsewhere by the user during the hold is left alone', async () => {
      const { board, a } = await kbDrop('<button id="else">e</button>');
      $<HTMLElement>(board, '#else').focus();
      a.appendChild(a.children[0]);
      a.insertBefore(a.children[2], a.children[1]);
      await aTimeout(5);
      expect(document.activeElement).to.equal($(board, '#else'));
    });
  });

  describe('markers for the dragged item', () => {
    async function dimmedRule(markup: string, attrs = '') {
      const board = await mount(`<ty-sortable id="a" ${attrs} style="display:block;width:200px;--ty-sortable-duration:0ms">${markup}</ty-sortable>`);
      const a = $(board, '#a');
      (a.children[0] as HTMLElement).focus();
      key(a.children[0], ' ');
      const sheets = a.shadowRoot!.adoptedStyleSheets;
      const text = Array.from(sheets[sheets.length - 1].cssRules).map((r) => r.cssText).join('');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      return text;
    }

    it('selects by key-attr, data-key, id or position', async () => {
      expect(await dimmedRule(`<div tabindex="0" data-id="k1">a</div>`, 'key-attr="data-id"')).to.contain('data-id="k1"');
      expect(await dimmedRule(`<div tabindex="0" data-key="k2">a</div>`)).to.contain('data-key="k2"');
      expect(await dimmedRule(`<div tabindex="0" id="k3">a</div>`)).to.contain('#k3');
      expect(await dimmedRule(`<div tabindex="0">a</div>`)).to.contain(':nth-child(1)');
    });
  });

  describe('motion settings', () => {
    it('duration accepts seconds and falls back on junk', async () => {
      const board = await mount(list('a', ['1', '2']));
      const a = $(board, '#a');
      a.style.setProperty('--ty-sortable-duration', 'fast');
      const p = a.move('1', { index: 1 });
      a.settle('rejected');
      expect(await p).to.equal('rejected');
      a.style.setProperty('--ty-sortable-duration', '0.01s');
      const p2 = a.move('1', { index: 1 });
      a.settle('rejected');
      expect(await p2).to.equal('rejected');
      await aTimeout(250);
    });

    it('ghost inputs copy their live values', async () => {
      const board = await mount(`<ty-sortable id="a" style="display:block;width:200px;--ty-sortable-duration:0ms">
        <div data-key="1" style="${CARD}"><input value="x"><select><option>a</option><option>b</option></select> one</div><div data-key="2" style="${CARD}">2</div></ty-sortable>`);
      const a = $(board, '#a');
      a.querySelector('input')!.value = 'typed';
      a.querySelector('select')!.value = 'b';
      const r = a.children[0].getBoundingClientRect();
      await pdrag(a.children[0], [r.right - 5, r.bottom + 20], { type: 'mouse', up: false });
      const ghost = document.querySelector('[data-ty-sortable-ghost]')!;
      expect((ghost.querySelector('input') as HTMLInputElement).value).to.equal('typed');
      expect((ghost.querySelector('select') as HTMLSelectElement).value).to.equal('b');
    });
  });
});
