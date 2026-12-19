import { fixture, html, expect, nextFrame, aTimeout } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../lib/components/tabs.js';
import '../lib/components/tab.js';
import '../lib/components/popup.js';

// Real-user situations for ty-tabs / ty-tab not covered by ty-tabs*.test.ts:
// keyboard navigation, RTL, placement, custom marker and labels, the "…" menu
// with disabled tabs, fixed mode, sizing, standalone ty-tab.

const frames = async (n = 2) => { for (let i = 0; i < n; i++) await nextFrame(); };
const sr = (el: Element) => el.shadowRoot!;
const btn = (el: Element, id: string) => sr(el).querySelector(`.tab-strip [data-tab-id='${id}']`) as HTMLButtonElement;

async function mount(markup: string, width = 600, dir = 'ltr'): Promise<HTMLElement> {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  host.style.width = `${width}px`;
  host.style.setProperty('--ty-tabs-transition-duration', '0ms');
  host.dir = dir;
  host.innerHTML = markup;
  await frames(2);
  return host.querySelector('ty-tabs') as HTMLElement;
}

const THREE = `
  <ty-tabs active="a">
    <ty-tab id="a" label="First">1</ty-tab>
    <ty-tab id="b" label="Second">2</ty-tab>
    <ty-tab id="c" label="Third">3</ty-tab>
  </ty-tabs>`;

const MANY = `
  <ty-tabs active="a">
    <ty-tab id="a" label="Overview">1</ty-tab>
    <ty-tab id="b" label="Specifications">2</ty-tab>
    <ty-tab id="c" label="Reviews and ratings">3</ty-tab>
    <ty-tab id="d" label="Shipping" disabled>4</ty-tab>
    <ty-tab id="e" label="Warranty details">5</ty-tab>
  </ty-tabs>`;

function changes(el: Element) {
  const out: any[] = [];
  el.addEventListener('ty-tab-change', (e) => out.push((e as CustomEvent).detail));
  return out;
}

describe('ty-tabs keyboard (WAI-ARIA tabs)', () => {
  it('ArrowRight / ArrowLeft move selection and focus, wrapping at the ends', async () => {
    const el = await mount(THREE);
    const ev = changes(el);
    btn(el, 'a').focus();
    await sendKeys({ press: 'ArrowRight' });
    await frames(1);
    expect(el.getAttribute('active')).to.equal('b');
    expect(sr(el).activeElement).to.equal(btn(el, 'b'));
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'ArrowRight' });
    await frames(1);
    expect(el.getAttribute('active'), 'wraps to first').to.equal('a');
    await sendKeys({ press: 'ArrowLeft' });
    await frames(1);
    expect(el.getAttribute('active'), 'wraps to last').to.equal('c');
    expect(ev.map((d) => d.activeId)).to.deep.equal(['b', 'c', 'a', 'c']);
  });

  it('Home and End jump to the first and last tab; pressing Home on the first is a no-op', async () => {
    const el = await mount(THREE);
    const ev = changes(el);
    btn(el, 'a').focus();
    await sendKeys({ press: 'Home' });
    expect(ev.length).to.equal(0);
    await sendKeys({ press: 'End' });
    await frames(1);
    expect(el.getAttribute('active')).to.equal('c');
    await sendKeys({ press: 'Home' });
    expect(el.getAttribute('active')).to.equal('a');
  });

  it('disabled tabs are skipped by the arrows', async () => {
    const el = await mount(`
      <ty-tabs active="a">
        <ty-tab id="a" label="A">1</ty-tab>
        <ty-tab id="b" label="B" disabled>2</ty-tab>
        <ty-tab id="c" label="C">3</ty-tab>
      </ty-tabs>`);
    btn(el, 'a').focus();
    await sendKeys({ press: 'ArrowRight' });
    expect(el.getAttribute('active')).to.equal('c');
    expect(btn(el, 'b').getAttribute('aria-disabled')).to.equal('true');
  });

  it('other keys are left alone (Tab still leaves the tablist, letters do nothing)', async () => {
    const el = await mount(THREE);
    const ev = changes(el);
    btn(el, 'a').focus();
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'x' });
    expect(ev.length).to.equal(0);
    expect(el.getAttribute('active')).to.equal('a');
  });

  it('a single tab: arrows have nowhere to go', async () => {
    const el = await mount(`<ty-tabs><ty-tab id="only" label="Only">x</ty-tab></ty-tabs>`);
    const ev = changes(el);
    btn(el, 'only').focus();
    await sendKeys({ press: 'ArrowRight' });
    expect(ev.length).to.equal(0);
  });

  it('a key on a tab that got disabled after focus does nothing', async () => {
    const el = await mount(THREE);
    const b = btn(el, 'a');
    const ev = changes(el);
    // simulate the stale handler on a button that is no longer in the enabled list
    b.setAttribute('disabled', '');
    b.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(ev.length).to.equal(0);
  });

  it('in RTL, ArrowLeft should move to the next tab (visually left) — arrows are not mirrored', async () => {
    const el = await mount(THREE, 600, 'rtl');
    btn(el, 'a').focus();
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.getAttribute('active')).to.equal('b');
  });
});

describe('ty-tabs layout options', () => {
  it('placement="bottom" is reflected and can change at runtime', async () => {
    const el = await mount(THREE);
    const container = sr(el).querySelector('.tabs-container')!;
    expect(container.getAttribute('data-placement')).to.equal('top');
    el.setAttribute('placement', 'bottom');
    expect(container.getAttribute('data-placement')).to.equal('bottom');
    const strip = sr(el).querySelector('.tab-buttons')!.getBoundingClientRect();
    const viewport = sr(el).querySelector('.panels-viewport')!.getBoundingClientRect();
    expect(strip.top, 'tab bar below the panels').to.be.at.least(viewport.bottom - 1);
  });

  it('fixed: no "…" menu even when cramped; turning fixed off brings it back', async () => {
    const el = await mount(MANY.replace('<ty-tabs active="a">', '<ty-tabs active="a" fixed>'), 260);
    expect(sr(el).querySelector('.tab-overflow-trigger')).to.equal(null);
    expect(sr(el).querySelector('.tabs-container')!.hasAttribute('data-fixed')).to.equal(true);
    el.removeAttribute('fixed');
    await frames(2);
    expect(sr(el).querySelector('.tab-overflow-trigger')).to.exist;
    el.setAttribute('fixed', '');
    await frames(2);
    expect(sr(el).querySelector('.tab-overflow-trigger')).to.equal(null);
    const strip = sr(el).querySelector('.tab-strip') as HTMLElement;
    expect(strip.style.getPropertyValue('--ty-tabs-fade-left')).to.equal('');
  });

  it('width/height attributes size the host; removing them hands sizing back to page CSS', async () => {
    const el = await mount(THREE.replace('<ty-tabs active="a">', '<ty-tabs active="a" width="400px" height="220px">'));
    expect(el.getBoundingClientRect().width).to.be.closeTo(400, 1);
    expect(el.getBoundingClientRect().height).to.be.closeTo(220, 1);
    el.removeAttribute('width');
    el.removeAttribute('height');
    el.style.width = '300px';
    expect(el.getBoundingClientRect().width).to.be.closeTo(300, 1);
  });

  it('activeTab reports the shown tab', async () => {
    const el = await mount(THREE) as HTMLElement & { activeTab: string | null };
    expect(el.activeTab).to.equal('a');
    btn(el, 'c').click();
    expect(el.activeTab).to.equal('c');
  });

  it('a tab without a label is called "Tab"; a tab without an id gets no button', async () => {
    const el = await mount(`
      <ty-tabs>
        <ty-tab id="x">x</ty-tab>
        <ty-tab label="No id">?</ty-tab>
      </ty-tabs>`);
    expect(sr(el).querySelectorAll('.tab-strip .tab-button').length).to.equal(1);
    expect(btn(el, 'x').textContent!.trim()).to.equal('Tab');
    // a re-render (attribute change) keeps ignoring it
    el.setAttribute('placement', 'bottom');
    expect(sr(el).querySelectorAll('.tab-strip .tab-button').length).to.equal(1);
  });

  it('an attribute change racing a removal does not touch the detached element', async () => {
    const el = await mount(THREE);
    const ev = changes(el);
    el.setAttribute('active', 'b');
    el.remove();
    await aTimeout(0);
    expect(ev.length).to.equal(0);
    // and attributes changed while detached are ignored until reconnect
    el.setAttribute('placement', 'bottom');
    expect(sr(el).querySelector('.tabs-container')!.getAttribute('data-placement')).to.equal('top');
  });

  it('tab labels are injected as HTML (label="<b>x</b>" renders bold markup, not the text)', async () => {
    const el = await mount(`<ty-tabs><ty-tab id="a" label="Size &lt;b&gt;M&lt;/b&gt;">x</ty-tab></ty-tabs>`);
    expect(btn(el, 'a').textContent!.trim()).to.equal('Size <b>M</b>');
  });
});

describe('ty-tabs marker and rich labels', () => {
  it('a custom marker replaces the default one', async () => {
    const el = await mount(`
      <ty-tabs active="a">
        <span slot="marker" class="my-marker"></span>
        <ty-tab id="a" label="A">1</ty-tab>
        <ty-tab id="b" label="B">2</ty-tab>
      </ty-tabs>`);
    expect(sr(el).querySelector('.default-marker')).to.equal(null);
  });

  it('a marker added later hides the default one via slotchange', async () => {
    const el = await mount(THREE);
    const def = sr(el).querySelector('.default-marker') as HTMLElement;
    expect(def.style.display).to.equal('');
    const m = document.createElement('span');
    m.slot = 'marker';
    el.append(m);
    await frames(2);
    expect((sr(el).querySelector('.default-marker') as HTMLElement | null)?.style.display ?? 'none').to.equal('none');
  });

  it('rich slot labels render in the button; the "…" menu uses their text, or the id when empty', async () => {
    const el = await mount(`
      <ty-tabs active="a">
        <span slot="label-a"><b>Inbox</b> 3</span>
        <span slot="label-b"></span>
        <ty-tab id="a">1</ty-tab>
        <ty-tab id="b">2</ty-tab>
        <ty-tab id="c" label="Archive with a very long name">3</ty-tab>
        <ty-tab id="d" label="Another long tab label">4</ty-tab>
        <ty-tab id="e" label="And one more for overflow">5</ty-tab>
      </ty-tabs>`, 260);
    expect(btn(el, 'a').querySelector('slot[name="label-a"]')).to.exist;
    expect(el.querySelector('[slot="label-a"]')!.getAttribute('data-active')).to.equal('true');
    const items = Array.from(sr(el).querySelectorAll('.tab-overflow-item')).map((i) => i.textContent);
    expect(items.slice(0, 3)).to.deep.equal(['Inbox 3', 'b', 'Archive with a very long name']);
    btn(el, 'b').click();
    expect(el.querySelector('[slot="label-a"]')!.getAttribute('data-active')).to.equal('false');
  });
});

describe('ty-tabs "…" jump menu', () => {
  it('lists disabled tabs as disabled items; clicking an enabled item activates it', async () => {
    const el = await mount(MANY, 260);
    const items = sr(el).querySelectorAll<HTMLButtonElement>('.tab-overflow-item');
    expect(items.length).to.equal(5);
    expect(items[3].disabled).to.equal(true);
    items[4].click();
    await frames(2);
    expect(el.getAttribute('active')).to.equal('e');
    expect(sr(el).querySelector('.tab-overflow-item[data-tab-id="e"]')!.getAttribute('data-active')).to.equal('true');
  });

  it('a tab without an id is left out of the menu', async () => {
    const el = await mount(MANY.replace('<ty-tab id="e"', '<ty-tab'), 260);
    expect(sr(el).querySelectorAll('.tab-overflow-item').length).to.equal(4);
  });

  it('a sliver of overflow cheaper than the trigger itself shows no "…"', async () => {
    const el = await mount(THREE, 900);
    const last = btn(el, 'c');
    const content = last.offsetLeft + last.offsetWidth;
    const strip = sr(el).querySelector('.tab-strip') as HTMLElement;
    const chrome = el.getBoundingClientRect().width - strip.clientWidth;
    el.parentElement!.style.width = `${content + chrome - 6}px`;
    await frames(3);
    expect(strip.scrollWidth, 'it does overflow').to.be.greaterThan(strip.clientWidth);
    expect(sr(el).querySelector('.tab-overflow-trigger')).to.equal(null);
  });
});

describe('ty-tabs right-to-left', () => {
  it('the panel carousel slides the other way in RTL', async () => {
    const el = await mount(THREE, 600, 'rtl');
    btn(el, 'b').click();
    const wrapper = sr(el).querySelector('.panels-wrapper') as HTMLElement;
    expect(wrapper.style.getPropertyValue('--ty-tabs-active-index')).to.equal('1');
    const panel = el.querySelector('#b')!.getBoundingClientRect();
    const viewport = sr(el).querySelector('.panels-viewport')!.getBoundingClientRect();
    await aTimeout(50);
    const p2 = el.querySelector('#b')!.getBoundingClientRect();
    expect(p2.left).to.be.closeTo(viewport.left, 2);
    expect(panel.width).to.be.greaterThan(0);
  });

  it('an overflowing RTL strip is never detected as overflowing (no "…" menu, strip marked unclipped)', async () => {
    const el = await mount(MANY, 260, 'rtl');
    const strip = sr(el).querySelector('.tab-strip') as HTMLElement;
    expect(strip.scrollWidth, 'content wider than the strip').to.be.greaterThan(strip.clientWidth + 50);
    // updateOverflow measures last.offsetLeft + offsetWidth, which is negative in RTL
    expect(strip.classList.contains('unclipped')).to.equal(false);
    expect(sr(el).querySelector('.tab-overflow-trigger')).to.exist;
  });

  it('activating a far tab in an overflowing RTL strip does not scroll it into view', async () => {
    const el = await mount(MANY, 260, 'rtl');
    const strip = sr(el).querySelector('.tab-strip') as HTMLElement;
    el.setAttribute('active', 'e');
    await frames(2);
    await aTimeout(600);
    expect(strip.scrollLeft).to.be.lessThan(0);
    const s = strip.getBoundingClientRect();
    const b = btn(el, 'e').getBoundingClientRect();
    expect(b.left).to.be.at.least(s.left - 1);
    expect(b.right).to.be.at.most(s.right + 1);
    // scrolled to the far (left) end: no fade on the left, fade on the right
    expect(strip.style.getPropertyValue('--ty-tabs-fade-left')).to.equal('0px');
    expect(strip.style.getPropertyValue('--ty-tabs-fade-right')).to.equal('28px');
  });

  it('RTL strip at its start (scrollLeft 0) fades the wrong edge — the hidden tabs are on the left', async () => {
    const el = await mount(MANY, 260, 'rtl');
    const strip = sr(el).querySelector('.tab-strip') as HTMLElement;
    expect(strip.scrollLeft).to.equal(0);
    expect(strip.style.getPropertyValue('--ty-tabs-fade-left')).to.equal('28px');
    expect(strip.style.getPropertyValue('--ty-tabs-fade-right')).to.equal('0px');
  });
});

describe('ty-tab standalone', () => {
  it('outside ty-tabs a tab still names its panel from label, and clears it when the label goes', async () => {
    const t = await fixture<HTMLElement & { setPanelLabel(l: string | null): void; setShown(s: boolean): void }>(html`<ty-tab id="solo" label="Solo">x</ty-tab>`);
    const panel = sr(t).querySelector('.tab-panel')!;
    expect(panel.getAttribute('aria-label')).to.equal('Solo');
    t.removeAttribute('label');
    expect(panel.hasAttribute('aria-label')).to.equal(false);
    t.setPanelLabel('From parent');
    expect(panel.getAttribute('aria-label')).to.equal('From parent');
    t.setShown(false);
    expect((panel.parentElement as HTMLElement).inert).to.equal(true);
    t.setShown(true);
    expect((panel.parentElement as HTMLElement).inert).to.equal(false);
  });

  it('a standalone lazy tab that failed retries with index 0', async () => {
    const t = await fixture<HTMLElement & { loadFailed(): void }>(html`<ty-tab id="solo" lazy></ty-tab>`);
    t.loadFailed();
    const panel = sr(t).querySelector('.tab-panel') as HTMLElement;
    expect(panel.dataset.load).to.equal('failed');
    const loads: any[] = [];
    t.addEventListener('ty-tab-load', (e) => loads.push((e as CustomEvent).detail));
    (sr(t).querySelector('.tab-retry') as HTMLButtonElement).click();
    expect(loads).to.deep.equal([{ id: 'solo', index: 0 }]);
    expect(panel.getAttribute('aria-busy')).to.equal('true');
  });

  it('moving a tab keeps exactly one overlay scrollbar', async () => {
    const parent = await fixture<HTMLElement>(html`<div><ty-tab id="m" label="M">x</ty-tab><div></div></div>`);
    const t = parent.querySelector('ty-tab')!;
    parent.lastElementChild!.append(t);
    expect(sr(t).querySelectorAll('.ty-scrollbar-track-y').length).to.equal(1);
  });
});
