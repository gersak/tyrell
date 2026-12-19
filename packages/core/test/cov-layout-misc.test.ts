import { fixture, html, expect, nextFrame, aTimeout, oneEvent } from '@open-wc/testing';
import '../lib/components/resize-observer.js';
import '../lib/components/scroll-container.js';
import { getSize, onResize, getAllSizes, updateSize, removeSize } from '../lib/utils/resize-observer.js';

const frames = async (n = 2) => { for (let i = 0; i < n; i++) await nextFrame(); };

describe('resize-observer registry', () => {
  afterEach(() => { removeSize('reg'); });

  it('stores sizes, notifies subscribers and replays the current size on subscribe', () => {
    const seen: any[] = [];
    const off = onResize('reg', (s) => seen.push(s));
    expect(seen).to.deep.equal([]);
    updateSize('reg', 100, 50);
    expect(getSize('reg')).to.deep.equal({ width: 100, height: 50 });
    expect(getAllSizes().reg).to.deep.equal({ width: 100, height: 50 });
    const late: any[] = [];
    const off2 = onResize('reg', (s) => late.push(s));
    expect(late).to.deep.equal([{ width: 100, height: 50 }]);
    off();
    updateSize('reg', 200, 60);
    expect(seen.length).to.equal(1);
    expect(late.length).to.equal(2);
    off2();
    off2(); // unsubscribing twice is harmless
    updateSize('reg', 1, 1);
    expect(late.length).to.equal(2);
  });

  it('removeSize forgets the size', () => {
    updateSize('reg', 5, 5);
    removeSize('reg');
    expect(getSize('reg')).to.equal(undefined);
  });
});

describe('ty-resize-observer', () => {
  it('publishes its content size under its id and follows resizes', async () => {
    const host = await fixture<HTMLElement>(html`<div style="width:300px"><ty-resize-observer id="ro1" style="display:block;height:40px"></ty-resize-observer></div>`);
    await frames(2);
    expect(getSize('ro1')).to.deep.equal({ width: 300, height: 40 });
    const seen: any[] = [];
    const off = onResize('ro1', (s) => seen.push(s));
    host.style.width = '200px';
    await frames(2);
    expect(getSize('ro1')!.width).to.equal(200);
    expect(seen.at(-1)).to.deep.equal({ width: 200, height: 40 });
    off();
  });

  it('without an id it observes but publishes nothing', async () => {
    const el = await fixture<HTMLElement>(html`<ty-resize-observer style="display:block;width:10px;height:10px"></ty-resize-observer>`);
    await frames(2);
    expect(Object.keys(getAllSizes())).not.to.include('');
    el.remove();
  });

  it('debounce delays publishing until resizing settles', async () => {
    const host = await fixture<HTMLElement>(html`<div style="width:300px"><ty-resize-observer id="ro2" debounce="80" style="display:block;height:20px"></ty-resize-observer></div>`);
    const el = host.firstElementChild as HTMLElement & { debounce: number };
    expect(el.debounce).to.equal(80);
    await frames(2);
    expect(getSize('ro2')).to.equal(undefined);
    host.style.width = '250px';
    await frames(2);
    expect(getSize('ro2')).to.equal(undefined);
    await aTimeout(120);
    expect(getSize('ro2')!.width).to.equal(250);
    el.debounce = 0;
    expect(el.getAttribute('debounce')).to.equal('0');
  });

  it('renaming the id moves the published size to the new name', async () => {
    const el = await fixture<HTMLElement>(html`<ty-resize-observer id="old" style="display:block;width:120px;height:30px"></ty-resize-observer>`);
    await frames(2);
    expect(getSize('old')).to.exist;
    el.id = 'new';
    expect(getSize('old')).to.equal(undefined);
    expect(getSize('new')).to.deep.equal({ width: 120, height: 30 });
    el.removeAttribute('id');
    expect(getSize('new')).to.equal(undefined);
  });

  it('removing the element clears its size and any pending debounce', async () => {
    const host = await fixture<HTMLElement>(html`<div style="width:300px"><ty-resize-observer id="gone" debounce="40" style="display:block;height:20px"></ty-resize-observer></div>`);
    await frames(2);
    const el = host.firstElementChild!;
    el.remove();
    await aTimeout(80);
    expect(getSize('gone')).to.equal(undefined);
  });

  it('a debounce set as a property before upgrade is applied', async () => {
    const real = document.createElement('div');
    real.innerHTML = '<ty-resize-observer id="pre"></ty-resize-observer>';
    const ro = real.firstElementChild as any;
    ro.debounce = 15;
    document.body.append(real);
    expect(ro.getAttribute('debounce')).to.equal('15');
    real.remove();
  });

  it('moving the element (disconnect + reconnect) silently drops every onResize subscriber', async () => {
    const host = await fixture<HTMLElement>(html`<div><div id="p1" style="width:300px"><ty-resize-observer id="mv" style="display:block;height:10px"></ty-resize-observer></div><div id="p2" style="width:150px"></div></div>`);
    await frames(2);
    const seen: any[] = [];
    onResize('mv', (s) => seen.push(s));
    host.querySelector('#p2')!.append(host.querySelector('ty-resize-observer')!);
    await frames(2);
    expect(getSize('mv')!.width).to.equal(150);
    expect(seen.at(-1)?.width, 'subscriber told about the new size').to.equal(150);
  });
});

describe('ty-scroll-container — remaining paths', () => {
  it('scrollToTop / scrollToBottom (smooth and instant)', async () => {
    const el = await fixture<any>(html`<ty-scroll-container max-height="100px"><div style="height:600px">x</div></ty-scroll-container>`);
    await frames(1);
    el.scrollToBottom(false);
    expect(el.scrollElement.scrollTop).to.equal(500);
    el.scrollToTop(false);
    expect(el.scrollElement.scrollTop).to.equal(0);
    el.scrollToBottom();
    await aTimeout(600);
    expect(el.scrollElement.scrollTop).to.equal(500);
    el.scrollToTop();
    await aTimeout(600);
    expect(el.scrollElement.scrollTop).to.equal(0);
  });

  it('setting boolean properties to false removes the attributes', async () => {
    const el = await fixture<any>(html`<ty-scroll-container custom-scrollbar overflow-x><div>x</div></ty-scroll-container>`);
    el.customScrollbar = false;
    el.overflowX = false;
    expect(el.hasAttribute('custom-scrollbar')).to.equal(false);
    expect(el.hasAttribute('overflow-x')).to.equal(false);
    expect(el.shadowRoot.querySelector('.ty-scrollbar-track-y')).to.equal(null);
  });

  it('re-setting an attribute to the same value is a no-op', async () => {
    const el = await fixture<any>(html`<ty-scroll-container custom-scrollbar max-height="80px"><div style="height:300px">x</div></ty-scroll-container>`);
    const track = el.shadowRoot.querySelector('.ty-scrollbar-track-y');
    el.setAttribute('custom-scrollbar', '');
    expect(el.shadowRoot.querySelector('.ty-scrollbar-track-y')).to.equal(track);
  });

  it('with scroll-anchoring, removing rows (no additions) does not shift the view', async () => {
    const el = await fixture<any>(html`<ty-scroll-container scroll-anchoring max-height="100px"><div style="height:200px">a</div><div style="height:200px">b</div></ty-scroll-container>`);
    await frames(1);
    el.scrollElement.scrollTop = 150;
    el.lastElementChild.remove();
    await frames(1);
    expect(el.scrollElement.scrollTop).to.be.at.most(150);
  });

  it('nearstart fires once when scrolling back to the top', async () => {
    const el = await fixture<any>(html`<ty-scroll-container max-height="100px" near-edge-threshold="20"><div style="height:1000px">x</div></ty-scroll-container>`);
    await frames(1);
    el.scrollElement.scrollTop = 500;
    await frames(2);
    setTimeout(() => { el.scrollElement.scrollTop = 0; });
    const ev = await oneEvent(el, 'nearstart');
    expect(ev.detail.scrollTop).to.equal(0);
  });

  it('RTL with overflow-x shows the RIGHT shadow at the start, where content actually hides on the LEFT', async () => {
    const host = await fixture<HTMLElement>(html`<div dir="rtl"><ty-scroll-container overflow-x style="width:200px"><div style="width:800px;height:20px">x</div></ty-scroll-container></div>`);
    const el = host.firstElementChild as any;
    await frames(2);
    const sr = el.shadowRoot;
    expect(el.scrollElement.scrollLeft).to.equal(0);
    expect(sr.querySelector('.shadow-left').classList.contains('visible'), 'left shadow: more content to the left').to.equal(true);
    expect(sr.querySelector('.shadow-right').classList.contains('visible'), 'right shadow: at the start edge').to.equal(false);
  });
});
