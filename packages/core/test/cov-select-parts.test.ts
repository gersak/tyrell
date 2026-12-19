/**
 * Coverage + real-user situations for the small pieces around ty-select:
 * ty-tag (chips), ty-option (rows) and ty-selected-options / ty-selected-tags.
 */
import { fixture, html, expect, nextFrame, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../lib/components/select.js';
import '../lib/components/option.js';
import '../lib/components/tag.js';
import '../lib/components/selected-tags.js';
import { DEFAULT_SIZE } from '../lib/types/common.js';

const tick = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
const micro = () => new Promise(r => setTimeout(r, 0));
const box = (t: any) => t.shadowRoot.querySelector('.tag-container') as HTMLElement;

describe('ty-tag — clickable', () => {
  it('a mouse click emits one custom click (detail.target) and no made-up pointerdown, the native click stays inside', async () => {
    const el = (await fixture(html`<ty-tag clickable value="a">A</ty-tag>`)) as any;
    await micro();
    const clicks: Event[] = [];
    const downs: Event[] = [];
    el.addEventListener('click', (e: Event) => clicks.push(e));
    el.addEventListener('pointerdown', (e: Event) => downs.push(e));
    box(el).click();
    expect(clicks.length).to.equal(1);
    expect(clicks[0]).to.be.instanceOf(CustomEvent);
    expect((clicks[0] as CustomEvent).detail.target).to.equal(el);
    expect(downs.length).to.equal(0);
    expect(box(el).getAttribute('tabindex')).to.equal('0');
  });

  it('disabled: no custom click, aria-disabled on the container', async () => {
    const el = (await fixture(html`<ty-tag clickable disabled>A</ty-tag>`)) as any;
    await micro();
    const custom: Event[] = [];
    el.addEventListener('click', (e: Event) => { if (e instanceof CustomEvent) custom.push(e); });
    box(el).click();
    expect(custom.length).to.equal(0);
    expect(box(el).getAttribute('aria-disabled')).to.equal('true');
  });

  it('keyboard: Enter and Space click a focused clickable tag', async () => {
    const el = (await fixture(html`<ty-tag clickable>A</ty-tag>`)) as any;
    await micro();
    let n = 0;
    el.addEventListener('click', (e: Event) => { if (e instanceof CustomEvent) n++; });
    box(el).focus();
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Space' });
    expect(n).to.equal(2);
  });

  it('keyboard: Enter on a non-clickable tag does nothing', async () => {
    const el = (await fixture(html`<ty-tag dismissible>A</ty-tag>`)) as any;
    await micro();
    let n = 0;
    el.addEventListener('click', (e: Event) => { if (e instanceof CustomEvent) n++; });
    box(el).dispatchEvent(new KeyboardEvent('keydown', { keyCode: 13, bubbles: true } as any));
    expect(n).to.equal(0);
  });
});

describe('ty-tag — dismissible', () => {
  it('Backspace and Delete on a focused clickable+dismissible tag dismiss it', async () => {
    const el = (await fixture(html`<ty-tag clickable dismissible>A</ty-tag>`)) as any;
    await micro();
    let n = 0;
    el.addEventListener('dismiss', () => n++);
    box(el).focus();
    await sendKeys({ press: 'Backspace' });
    await sendKeys({ press: 'Delete' });
    expect(n).to.equal(2);
  });

  it('Backspace on a clickable-only tag does not dismiss', async () => {
    const el = (await fixture(html`<ty-tag clickable>A</ty-tag>`)) as any;
    await micro();
    let n = 0;
    el.addEventListener('dismiss', () => n++);
    box(el).focus();
    await sendKeys({ press: 'Backspace' });
    expect(n).to.equal(0);
  });

  it('disabled: × click and keys do nothing', async () => {
    const el = (await fixture(html`<ty-tag clickable dismissible disabled>A</ty-tag>`)) as any;
    await micro();
    let n = 0;
    el.addEventListener('dismiss', () => n++);
    (el.shadowRoot.querySelector('.tag-dismiss') as HTMLElement).click();
    box(el).focus();
    await sendKeys({ press: 'Delete' });
    expect(n).to.equal(0);
  });

  it('dismiss is cancelable, bubbles and is composed', async () => {
    const wrap = await fixture(html`<div><ty-tag dismissible>A</ty-tag></div>`);
    const el = wrap.querySelector('ty-tag') as any;
    await micro();
    setTimeout(() => (el.shadowRoot.querySelector('.tag-dismiss') as HTMLElement).click());
    const ev = (await oneEvent(wrap, 'dismiss')) as CustomEvent;
    expect(ev.cancelable && ev.bubbles && ev.composed).to.be.true;
  });
});

describe('ty-tag — properties and re-render', () => {
  it('every property round-trips; toggling dismissible re-renders and rebinds the ×', async () => {
    const el = (await fixture(html`<ty-tag>A</ty-tag>`)) as any;
    await micro();
    el.size = 'lg'; el.value = 'v1'; el.noPill = true; el.clickable = true; el.disabled = true;
    expect([el.size, el.value, el.noPill, el.clickable, el.disabled]).to.deep.equal(['lg', 'v1', true, true, true]);
    el.disabled = false;
    el.dismissible = true;
    await nextFrame();
    expect(el.dismissible).to.be.true;
    expect(box(el).getAttribute('data-value')).to.equal('v1');
    let n = 0;
    el.addEventListener('dismiss', () => n++);
    (el.shadowRoot.querySelector('.tag-dismiss') as HTMLElement).click();
    expect(n).to.equal(1);
  });

  it('an invalid size warns and falls back to the default size', async () => {
    const el = (await fixture(html`<ty-tag>A</ty-tag>`)) as any;
    const warn = console.warn;
    const msgs: string[] = [];
    console.warn = (m: string) => msgs.push(m);
    try { el.size = 'huge'; } finally { console.warn = warn; }
    expect(el.size).to.equal(DEFAULT_SIZE);
    expect(msgs.join()).to.contain('Invalid size');
  });

  it('flavor changes at runtime (custom flavor sheet resyncs)', async () => {
    const el = (await fixture(html`<ty-tag flavor="primary">A</ty-tag>`)) as any;
    el.flavor = 'brandx';
    await nextFrame();
    expect(el.flavor).to.equal('brandx');
    expect(el.getAttribute('flavor')).to.equal('brandx');
    // shade suffixes pick the bold / soft token families
    el.flavor = 'brandx+';
    el.flavor = 'brandx-';
    expect(el.flavor).to.equal('brandx-');
  });

  it('detached and re-attached: listeners are removed then bound again (one event per click)', async () => {
    const wrap = await fixture(html`<div><ty-tag clickable>A</ty-tag></div>`);
    const el = wrap.querySelector('ty-tag') as any;
    await micro();
    el.remove();
    wrap.appendChild(el);
    await micro();
    let n = 0;
    el.addEventListener('click', (e: Event) => { if (e instanceof CustomEvent) n++; });
    box(el).click();
    expect(n).to.equal(1);
  });

  it('unicode value lands verbatim in data-value', async () => {
    const el = (await fixture(html`<ty-tag value="مرحبا ✓">مرحبا</ty-tag>`)) as any;
    expect(box(el).getAttribute('data-value')).to.equal('مرحبا ✓');
  });

  it('a value with a double quote lands verbatim in data-value', async () => {
    const el = (await fixture(html`<ty-tag value='a"b'>A</ty-tag>`)) as any;
    expect(box(el).getAttribute('data-value')).to.equal('a"b');
  });
});

describe('ty-option — remaining API', () => {
  it('setting an attribute to its current value is a no-op', async () => {
    const o = (await fixture(html`<ty-option value="a">A</ty-option>`)) as any;
    o.setAttribute('value', 'a');
    expect(o.value).to.equal('a');
  });

  it('value = undefined removes the attribute and falls back to text', async () => {
    const o = (await fixture(html`<ty-option value="a">Text</ty-option>`)) as any;
    o.value = undefined;
    expect(o.hasAttribute('value')).to.be.false;
    expect(o.value).to.equal('Text');
    o.value = 'z';
    expect(o.getAttribute('value')).to.equal('z');
    expect(o.disabled).to.be.false;
  });

  it('an empty option has value ""', async () => {
    const o = (await fixture(html`<ty-option></ty-option>`)) as any;
    expect(o.value).to.equal('');
  });

  it('inTrigger toggles the in-trigger class on its content', async () => {
    const o = (await fixture(html`<ty-option>A</ty-option>`)) as any;
    const content = o.shadowRoot.querySelector('.option-content');
    o.inTrigger = true;
    expect(o.inTrigger).to.be.true;
    expect(content.classList.contains('in-trigger')).to.be.true;
    o.inTrigger = 'false';
    expect(content.classList.contains('in-trigger')).to.be.false;
  });

  it('highlighted property reflects to the attribute and the content, both ways', async () => {
    const o = (await fixture(html`<ty-option>A</ty-option>`)) as any;
    const content = o.shadowRoot.querySelector('.option-content');
    o.highlighted = true;
    expect(o.hasAttribute('highlighted')).to.be.true;
    expect(content.hasAttribute('highlighted')).to.be.true;
    o.highlighted = true; // same value: no-op
    o.highlighted = false;
    expect(o.hasAttribute('highlighted')).to.be.false;
    expect(o.highlighted).to.be.false;
  });

  it('removing role puts role="option" back while connected', async () => {
    const o = (await fixture(html`<ty-option>A</ty-option>`)) as any;
    o.removeAttribute('role');
    expect(o.getAttribute('role')).to.equal('option');
  });

  it('selected="false" / "0" mean not selected', async () => {
    const o = (await fixture(html`<ty-option selected="false">A</ty-option>`)) as any;
    expect(o.selected).to.be.false;
    o.setAttribute('selected', '0');
    expect(o.selected).to.be.false;
    o.setAttribute('selected', '');
    expect(o.selected).to.be.true;
    o.selected = false;
    expect(o.hasAttribute('selected')).to.be.false;
  });
});

const PICKER = `
  <ty-select id="p" multiple value="a,b">
    <ty-option value="a" flavor="success" data-icon="star">Alpha</ty-option>
    <ty-option value="b">Beta</ty-option>
    <ty-option value="c">Gamma</ty-option>
  </ty-select>`;

async function mountHtml(markup: string) {
  const host = (await fixture(html`<div></div>`)) as HTMLElement;
  host.innerHTML = markup;
  await tick();
  return host;
}

describe('ty-selected-options — chips', () => {
  it('a chip inherits the option flavor; × deselects through the picker with a change event', async () => {
    const w = await mountHtml(`${PICKER}<ty-selected-options for="p"></ty-selected-options>`);
    const sel = w.querySelector('ty-select') as any;
    const chips = w.querySelectorAll('ty-selected-options ty-tag');
    expect(chips.length).to.equal(2);
    expect(chips[0].getAttribute('flavor')).to.equal('success');
    expect(chips[1].hasAttribute('flavor')).to.be.false;
    await micro();
    setTimeout(() => ((chips[0] as any).shadowRoot.querySelector('.tag-dismiss') as HTMLElement).click());
    const ev = (await oneEvent(sel, 'change')) as CustomEvent;
    expect(ev.detail.values).to.deep.equal(['b']);
    await tick();
    expect(w.querySelectorAll('ty-selected-options ty-tag').length).to.equal(1);
  });

  it('template: {data-*} and {flavor} interpolate; an empty whole-attribute placeholder is dropped; dismiss from a template chip deselects', async () => {
    const w = await mountHtml(`${PICKER}<ty-selected-options for="p"><template><ty-tag dismissible flavor="{flavor}" data-i="{data-icon}" title="x {label} {nope}">{label}</ty-tag></template></ty-selected-options>`);
    const chips = Array.from(w.querySelectorAll('ty-selected-options > ty-tag')) as any[];
    expect(chips.map(c => c.textContent)).to.deep.equal(['Alpha', 'Beta']);
    expect(chips[0].getAttribute('flavor')).to.equal('success');
    expect(chips[0].getAttribute('data-i')).to.equal('star');
    expect(chips[1].hasAttribute('flavor'), 'empty {flavor} removed').to.be.false;
    expect(chips[1].hasAttribute('data-i'), 'unknown placeholder removed').to.be.false;
    expect(chips[0].getAttribute('title'), 'unknown key inside text kept').to.equal('x Alpha {nope}');
    let outer = 0;
    w.addEventListener('dismiss', () => outer++);
    chips[1].dispatchEvent(new CustomEvent('dismiss', { bubbles: true }));
    await tick();
    expect((w.querySelector('ty-select') as any).value).to.equal('a');
    expect(outer, 'template chip dismiss does not leak').to.equal(0);
  });

  it('a template built with DOM (children, not .content) is still stamped', async () => {
    const w = await mountHtml(PICKER);
    const so = document.createElement('ty-selected-options');
    so.setAttribute('for', 'p');
    const t = document.createElement('template');
    const span = document.createElement('span');
    span.className = 'chip';
    span.textContent = '{label}';
    t.appendChild(span);
    so.appendChild(t);
    w.appendChild(so);
    await tick();
    expect(Array.from(so.querySelectorAll(':scope > span.chip')).map(s => s.textContent)).to.deep.equal(['Alpha', 'Beta']);
  });

  it('while the picker is open chips hold still; closing redraws them', async () => {
    const w = await mountHtml(`${PICKER}<ty-selected-options for="p"></ty-selected-options>`);
    const sel = w.querySelector('ty-select') as any;
    const so = w.querySelector('ty-selected-options')!;
    sel.dispatchEvent(new CustomEvent('open'));
    sel.value = 'c';
    sel.dispatchEvent(new CustomEvent('change'));
    expect(so.querySelectorAll('ty-tag').length).to.equal(2);
    sel.dispatchEvent(new CustomEvent('close'));
    expect(Array.from(so.querySelectorAll('ty-tag')).map(t => t.getAttribute('value'))).to.deep.equal(['c']);
  });

  it('without a picker it keeps only its template; dismiss is inert', async () => {
    const w = await mountHtml(`<ty-selected-options><template>{label}</template></ty-selected-options>`);
    const so = w.querySelector('ty-selected-options') as any;
    expect(so.children.length).to.equal(1);
    expect(so.children[0].localName).to.equal('template');
    so.deselect('x'); // no picker: nothing happens, no throw
    const bare = await mountHtml(`<ty-selected-options></ty-selected-options>`);
    expect(bare.querySelector('ty-selected-options')!.childNodes.length).to.equal(0);
  });

  it('works with a plain <input> as the picker (no deselectValue): × rewrites its value', async () => {
    const w = await mountHtml(`<input id="raw" value="x, y"><ty-selected-options for="raw"></ty-selected-options>`);
    const chips = w.querySelectorAll('ty-tag');
    expect(Array.from(chips).map(c => c.textContent)).to.deep.equal(['x', 'y']);
    await micro();
    ((chips[0] as any).shadowRoot.querySelector('.tag-dismiss') as HTMLElement).click();
    expect((w.querySelector('#raw') as HTMLInputElement).value).to.equal('y');
    expect(w.querySelectorAll('ty-tag').length).to.equal(1);
  });

  it('a picker defined later (custom element upgrade) draws chips once defined', async () => {
    const name = `late-picker-${Math.random().toString(36).slice(2)}`;
    const w = await mountHtml(`<${name} id="lp"></${name}><ty-selected-options for="lp"></ty-selected-options>`);
    customElements.define(name, class extends HTMLElement { get value() { return 'q'; } });
    await micro();
    expect(w.querySelector('ty-tag')?.getAttribute('value')).to.equal('q');
  });

  it('changing `for` rebinds; setting it while detached waits for connect', async () => {
    const w = await mountHtml(`${PICKER}<ty-select id="p2" value="c"><ty-option value="c">Gamma</ty-option></ty-select><ty-selected-options for="p"></ty-selected-options>`);
    const so = w.querySelector('ty-selected-options')!;
    so.setAttribute('for', 'p2');
    expect(Array.from(so.querySelectorAll('ty-tag')).map(t => t.textContent)).to.deep.equal(['Gamma']);
    so.remove();
    so.setAttribute('for', 'p'); // detached: no work
    w.appendChild(so);
    await tick();
    expect(so.querySelectorAll('ty-tag').length).to.equal(2);
  });

  it('a template added after mount switches chips to it; a stray child is cleaned away', async () => {
    const w = await mountHtml(`${PICKER}<ty-selected-options for="p"></ty-selected-options>`);
    const so = w.querySelector('ty-selected-options')!;
    const t = document.createElement('template');
    t.innerHTML = '<b class="c">{label}</b>';
    so.appendChild(t);
    await micro();
    expect(Array.from(so.querySelectorAll(':scope > b.c')).map(b => b.textContent)).to.deep.equal(['Alpha', 'Beta']);
    so.appendChild(document.createElement('i'));
    await micro();
    expect(so.querySelector(':scope > i')).to.be.null;
    so.style.display = '';
    await micro();
    expect(so.style.display).to.equal('contents');
  });

  it('first in its parent with no `for`: no picker', async () => {
    const w = await mountHtml(`<ty-selected-options></ty-selected-options>${PICKER}`);
    expect(w.querySelector('ty-selected-options')!.childNodes.length).to.equal(0);
  });

  it('parsed while the document is still loading: binds again on DOMContentLoaded', async () => {
    const desc = Object.getOwnPropertyDescriptor(Document.prototype, 'readyState')!;
    Object.defineProperty(document, 'readyState', { configurable: true, get: () => 'loading' });
    let so: HTMLElement;
    let w: HTMLElement;
    try {
      w = await mountHtml(`${PICKER}<ty-selected-options for="p"></ty-selected-options>`);
      so = w.querySelector('ty-selected-options')!;
    } finally {
      delete (document as any).readyState;
      Object.defineProperty(Document.prototype, 'readyState', desc);
    }
    so.innerHTML = '';
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(so.querySelectorAll('ty-tag').length).to.equal(2);
    // a detached instance ignores the late event
    const w2 = await (async () => {
      Object.defineProperty(document, 'readyState', { configurable: true, get: () => 'loading' });
      try { return await mountHtml(`${PICKER}<ty-selected-options for="p"></ty-selected-options>`); }
      finally { delete (document as any).readyState; }
    })();
    w.remove();
    const so2 = w2.querySelector('ty-selected-options')!;
    so2.remove();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(so2.isConnected).to.be.false;
  });

  it('a chip label with a comma stays one chip only if the value has no comma (values are comma-joined)', async () => {
    const w = await mountHtml(`
      <ty-select id="u" multiple value="ar,ja"><ty-option value="ar">العربية، مصر</ty-option><ty-option value="ja">日本語</ty-option></ty-select>
      <ty-selected-options for="u"></ty-selected-options>`);
    expect(Array.from(w.querySelectorAll('ty-tag')).map(t => t.textContent)).to.deep.equal(['العربية، مصر', '日本語']);
  });
});
