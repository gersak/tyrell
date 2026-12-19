import { fixture, html, expect, nextFrame, oneEvent, aTimeout } from '@open-wc/testing';
import '../lib/components/file-upload.js';

const sr = (el: any) => el.shadowRoot as ShadowRoot;
const q = (el: any, s: string) => sr(el).querySelector(s) as HTMLElement;
const file = (name: string, size = 2, type = 'text/plain') =>
  new File([new Uint8Array(size)], name, { type });

function pick(el: any, files: File[]) {
  const input = q(el, '.file-input') as HTMLInputElement;
  const dt = new DataTransfer();
  files.forEach((f) => dt.items.add(f));
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function drag(el: any, type: string, files: File[] = [], relatedTarget: EventTarget | null = null) {
  const dt = new DataTransfer();
  files.forEach((f) => dt.items.add(f));
  const ev = new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, relatedTarget });
  q(el, '.drop-zone').dispatchEvent(ev);
  return ev;
}

describe('ty-file-upload: picking and the change event', () => {
  it('single mode keeps only the first picked file; detail carries value/files/names', async () => {
    const el = (await fixture(html`<ty-file-upload name="doc"></ty-file-upload>`)) as any;
    const p = oneEvent(el, 'change');
    pick(el, [file('a.txt'), file('b.txt')]);
    const e = (await p) as CustomEvent;
    expect(e.detail.names).to.deep.equal(['a.txt']);
    expect(e.detail.value).to.equal(e.detail.files);
    expect(e.bubbles && e.composed).to.equal(true);
    expect(el.files.map((f: File) => f.name)).to.deep.equal(['a.txt']);
  });

  it('multiple mode keeps all files, pluralises the hint and hides the upload icon', async () => {
    const el = (await fixture(html`<ty-file-upload multiple></ty-file-upload>`)) as any;
    expect((q(el, '.file-input') as HTMLInputElement).multiple).to.equal(true);
    pick(el, [file('a.txt'), file('b.txt')]);
    expect(el.files.length).to.equal(2);
    expect(q(el, '.upload-hint').textContent).to.equal('2 files selected');
    expect(q(el, '.upload-icon').style.display).to.equal('none');
    expect(q(el, '.drop-zone').classList.contains('has-files')).to.equal(true);
  });

  it('files getter returns a copy', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    pick(el, [file('a.txt')]);
    el.files.pop();
    expect(el.files.length).to.equal(1);
  });

  it('an empty change (cancelled picker) keeps the current selection', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    pick(el, [file('a.txt')]);
    pick(el, []);
    expect(el.files.length).to.equal(1);
  });

  it('formats sizes in B, KB, MB and GB', async () => {
    const el = (await fixture(html`<ty-file-upload multiple></ty-file-upload>`)) as any;
    const fake = (name: string, size: number) => {
      const f = file(name);
      Object.defineProperty(f, 'size', { value: size });
      return f;
    };
    el.setFiles([fake('b', 10), fake('k', 2048), fake('m', 3 * 1024 * 1024), fake('g', 5 * 1024 ** 3)]);
    const sizes = [...sr(el).querySelectorAll('.file-size')].map((n) => n.textContent);
    expect(sizes).to.deep.equal(['10 B', '2.0 KB', '3.0 MB', '5.0 GB']);
  });

  it('renders unicode and long names as text with a title tooltip and a labelled remove button', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    const name = 'تقرير-<b>x</b>-' + 'ä'.repeat(120) + '.pdf';
    pick(el, [file(name)]);
    const n = q(el, '.file-name');
    expect(n.textContent).to.equal(name);
    expect(n.title).to.equal(name);
    expect(n.children.length).to.equal(0);
    expect(q(el, '.file-remove').getAttribute('aria-label')).to.equal(`Remove ${name}`);
  });
});

describe('ty-file-upload: removing files', () => {
  it('remove button drops that file, clears the native input and emits change', async () => {
    const el = (await fixture(html`<ty-file-upload multiple></ty-file-upload>`)) as any;
    pick(el, [file('a.txt'), file('b.txt'), file('c.txt')]);
    await aTimeout(0);
    const clicked = { n: 0 };
    (q(el, '.file-input') as HTMLInputElement).click = () => clicked.n++;
    const p = oneEvent(el, 'change');
    (sr(el).querySelectorAll('.file-remove')[1] as HTMLElement).click();
    const e = (await p) as CustomEvent;
    expect(e.detail.names).to.deep.equal(['a.txt', 'c.txt']);
    expect((q(el, '.file-input') as HTMLInputElement).value).to.equal('');
    expect(clicked.n).to.equal(0); // remove click must not reopen the picker
  });

  it('removing the last file restores the default hint and the upload icon', async () => {
    const el = (await fixture(html`<ty-file-upload accept=".pdf"></ty-file-upload>`)) as any;
    pick(el, [file('a.pdf')]);
    expect(q(el, '.upload-sub-hint').style.display).to.equal('none');
    q(el, '.file-remove').click();
    expect(el.files.length).to.equal(0);
    expect(q(el, '.upload-icon').style.display).to.equal('');
    expect(q(el, '.upload-sub-hint').style.display).to.equal('');
    expect(q(el, '.upload-hint').querySelector('.browse-link')).to.exist;
  });

  it('disabled upload does not let the user remove selected files', async () => {
    const el = (await fixture(html`<ty-file-upload multiple></ty-file-upload>`)) as any;
    pick(el, [file('a.txt'), file('b.txt')]);
    el.disabled = true;
    await nextFrame();
    q(el, '.file-remove').click();
    expect(el.files.length).to.equal(2);
  });
});

describe('ty-file-upload: keyboard, mouse, focus', () => {
  it('click, Enter and Space open the picker; other keys do not', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    let n = 0;
    (q(el, '.file-input') as HTMLInputElement).click = () => n++;
    const zone = q(el, '.drop-zone');
    zone.click();
    for (const key of ['Enter', ' ', 'a', 'Tab']) {
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      zone.dispatchEvent(ev);
      expect(ev.defaultPrevented).to.equal(key === 'Enter' || key === ' ');
    }
    expect(n).to.equal(3);
  });

  it('disabled: no picker on click/keys, tabindex -1, aria-disabled, input disabled', async () => {
    const el = (await fixture(html`<ty-file-upload disabled></ty-file-upload>`)) as any;
    let n = 0;
    (q(el, '.file-input') as HTMLInputElement).click = () => n++;
    const zone = q(el, '.drop-zone');
    zone.click();
    zone.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(n).to.equal(0);
    expect(zone.tabIndex).to.equal(-1);
    expect(zone.getAttribute('aria-disabled')).to.equal('true');
    expect(zone.classList.contains('disabled')).to.equal(true);
    expect((q(el, '.file-input') as HTMLInputElement).disabled).to.equal(true);
  });

  it('focus() moves focus to the drop zone, which gains/loses the focused class', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    el.focus();
    expect(sr(el).activeElement).to.equal(q(el, '.drop-zone'));
    expect(q(el, '.drop-zone').classList.contains('focused')).to.equal(true);
    q(el, '.drop-zone').blur();
    expect(q(el, '.drop-zone').classList.contains('focused')).to.equal(false);
  });

  it('focus() before first render falls back to the host', async () => {
    const el = document.createElement('ty-file-upload') as any;
    expect(() => el.focus()).not.to.throw();
  });

  it('aria-label follows placeholder, falling back to "Upload files"', async () => {
    const el = (await fixture(html`<ty-file-upload placeholder="Upload CV"></ty-file-upload>`)) as any;
    expect(q(el, '.drop-zone').getAttribute('aria-label')).to.equal('Upload CV');
    el.placeholder = '';
    await nextFrame();
    expect(q(el, '.drop-zone').getAttribute('aria-label')).to.equal('Upload files');
    expect(q(el, '.upload-hint').querySelector('.browse-link')).to.exist;
  });
});

describe('ty-file-upload: drag and drop', () => {
  it('dragover highlights once, dragleave to the outside clears, child leave keeps it', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    const zone = q(el, '.drop-zone');
    expect(drag(el, 'dragover').defaultPrevented).to.equal(true);
    drag(el, 'dragover');
    expect(zone.classList.contains('drag-active')).to.equal(true);
    expect(el._isDragging).to.equal(true);
    drag(el, 'dragleave', [], q(el, '.upload-icon'));
    expect(zone.classList.contains('drag-active')).to.equal(true);
    drag(el, 'dragleave', [], document.body);
    expect(zone.classList.contains('drag-active')).to.equal(false);
  });

  it('a re-render while dragging keeps the drag-active class', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    drag(el, 'dragover');
    el.label = 'Docs';
    await nextFrame();
    expect(q(el, '.drop-zone').classList.contains('drag-active')).to.equal(true);
  });

  it('drop filters by accept (extension, wildcard mime, exact mime, blank entries)', async () => {
    const el = (await fixture(html`<ty-file-upload multiple accept=" .PDF, image/*, ,application/json"></ty-file-upload>`)) as any;
    const p = oneEvent(el, 'change');
    drag(el, 'dragover');
    const ev = drag(el, 'drop', [
      file('Report.pdf', 2, 'application/pdf'),
      file('pic.png', 2, 'image/png'),
      file('data.json', 2, 'application/json'),
      file('notes.txt', 2, 'text/plain'),
    ]);
    expect(ev.defaultPrevented).to.equal(true);
    const e = (await p) as CustomEvent;
    expect(e.detail.names).to.deep.equal(['Report.pdf', 'pic.png', 'data.json']);
    expect(q(el, '.drop-zone').classList.contains('drag-active')).to.equal(false);
  });

  it('drop with no accept takes any file; drop with only rejected files changes nothing', async () => {
    const any = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    drag(any, 'drop', [file('x.bin', 2, '')]);
    expect(any.files.length).to.equal(1);

    const strict = (await fixture(html`<ty-file-upload accept=".pdf"></ty-file-upload>`)) as any;
    let fired = false;
    strict.addEventListener('change', () => (fired = true));
    drag(strict, 'drop', [file('x.txt')]);
    await aTimeout(5);
    expect(fired).to.equal(false);
    expect(strict.files.length).to.equal(0);
    expect(strict.matchesAccept(file('A.Pdf'))).to.equal(true);
  });

  it('a drop event without dataTransfer is ignored safely', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    q(el, '.drop-zone').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true }));
    expect(el.files.length).to.equal(0);
  });

  it('disabled ignores dragover and drop', async () => {
    const el = (await fixture(html`<ty-file-upload disabled></ty-file-upload>`)) as any;
    expect(drag(el, 'dragover').defaultPrevented).to.equal(false);
    drag(el, 'drop', [file('a.txt')]);
    expect(el.files.length).to.equal(0);
    expect(q(el, '.drop-zone').classList.contains('drag-active')).to.equal(false);
  });
});

describe('ty-file-upload: label, sub-hint, error', () => {
  it('label is hidden when empty, shows text and a required star', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    expect(q(el, '.upload-label').style.display).to.equal('none');
    el.label = 'السيرة الذاتية';
    el.required = true;
    await nextFrame();
    const label = q(el, '.upload-label');
    expect(label.style.display).to.equal('');
    expect(label.firstChild!.textContent).to.equal('السيرة الذاتية');
    expect(label.querySelector('.required-icon')!.getAttribute('aria-hidden')).to.equal('true');
    el.required = false;
    await nextFrame();
    expect(label.querySelector('.required-icon')).to.equal(null);
  });

  it('label is text, not markup', async () => {
    const el = (await fixture(html`<ty-file-upload label="<b>x</b>"></ty-file-upload>`)) as any;
    expect(q(el, '.upload-label').children.length).to.equal(0);
  });

  it('accept shows an "Accepted:" sub-hint only while empty', async () => {
    const el = (await fixture(html`<ty-file-upload accept=".pdf,.doc"></ty-file-upload>`)) as any;
    expect(q(el, '.upload-sub-hint').textContent).to.equal('Accepted: .pdf,.doc');
    expect((q(el, '.file-input') as HTMLInputElement).accept).to.equal('.pdf,.doc');
    el.accept = '';
    await nextFrame();
    expect(q(el, '.upload-sub-hint').style.display).to.equal('none');
  });

  it('error attribute shows message and error class; clearing hides it', async () => {
    const el = (await fixture(html`<ty-file-upload error="Too big"></ty-file-upload>`)) as any;
    expect(q(el, '.error-message').textContent).to.equal('Too big');
    expect(q(el, '.drop-zone').classList.contains('error')).to.equal(true);
    el.error = '';
    await nextFrame();
    expect(q(el, '.error-message').style.display).to.equal('none');
    expect(q(el, '.drop-zone').classList.contains('error')).to.equal(false);
  });

  it('property setters round-trip to getters', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    Object.assign(el, { multiple: true, accept: '.a', name: 'n', disabled: true, required: true, label: 'L', placeholder: 'P', error: 'E' });
    expect([el.multiple, el.accept, el.name, el.disabled, el.required, el.label, el.placeholder, el.error])
      .to.deep.equal([true, '.a', 'n', true, true, 'L', 'P', 'E']);
  });
});

describe('ty-file-upload: forms', () => {
  it('form getter, required validity, submit blocked until a file is picked', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-file-upload name="cv" required></ty-file-upload></form>`);
    const el = form.querySelector('ty-file-upload') as any;
    expect(el.form).to.equal(form);
    expect(form.checkValidity()).to.equal(false);
    pick(el, [file('cv.pdf')]);
    expect(form.checkValidity()).to.equal(true);
    expect((new FormData(form).get('cv') as File).name).to.equal('cv.pdf');
  });

  it('required but disabled is valid', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-file-upload name="cv" required disabled></ty-file-upload></form>`);
    expect(form.checkValidity()).to.equal(true);
  });

  it('empty named upload submits an empty file entry (like a native input)', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-file-upload name="cv"></ty-file-upload></form>`);
    const entries = new FormData(form).getAll('cv') as File[];
    expect(entries.length).to.equal(1);
    expect(entries[0].name).to.equal('');
    expect(entries[0].size).to.equal(0);
  });

  it('unnamed upload contributes nothing to FormData', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-file-upload></ty-file-upload></form>`);
    const el = form.querySelector('ty-file-upload') as any;
    pick(el, [file('a.txt')]);
    expect([...new FormData(form).keys()].length).to.equal(0);
  });

  it('multiple files are all submitted under the name', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-file-upload name="att" multiple></ty-file-upload></form>`);
    pick(form.querySelector('ty-file-upload') as any, [file('a'), file('b')]);
    expect((new FormData(form).getAll('att') as File[]).map((f) => f.name)).to.deep.equal(['a', 'b']);
  });

  it('form reset clears files, native input and restores the hint', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><ty-file-upload name="a" required></ty-file-upload></form>`);
    const el = form.querySelector('ty-file-upload') as any;
    pick(el, [file('a.txt')]);
    form.reset();
    expect(el.files.length).to.equal(0);
    expect(sr(el).querySelectorAll('.file-item').length).to.equal(0);
    expect(form.checkValidity()).to.equal(false);
  });

  it('form reset on a disconnected element does not render', async () => {
    const el = document.createElement('ty-file-upload') as any;
    expect(() => el.onFormReset()).not.to.throw();
  });
});

describe('ty-file-upload: lifecycle', () => {
  it('disconnect removes listeners; removing twice is a no-op', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    el.remove();
    expect(el._listenersSetup).to.equal(false);
    el.removeEventListeners();
    expect(el._listenersSetup).to.equal(false);
  });

  it('setupEventListeners is idempotent (no double handlers)', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    const h = el._dropZoneClickHandler;
    el.setupEventListeners();
    expect(el._dropZoneClickHandler).to.equal(h);
  });

  it('removeEventListeners tolerates a missing drop zone', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    q(el, '.drop-zone').remove();
    el.removeEventListeners();
    expect(el._listenersSetup).to.equal(true);
  });

  it('removeEventListeners skips null handlers', async () => {
    const el = (await fixture(html`<ty-file-upload></ty-file-upload>`)) as any;
    for (const k of Object.keys(el).filter((k) => k.endsWith('Handler'))) el[k] = null;
    el.removeEventListeners();
    expect(el._listenersSetup).to.equal(false);
  });

  it('after being moved in the DOM (disconnect+connect) the drop zone still opens the picker', async () => {
    const wrap = await fixture(html`<div><ty-file-upload></ty-file-upload><section></section></div>`);
    const el = wrap.querySelector('ty-file-upload') as any;
    wrap.querySelector('section')!.appendChild(el);
    await nextFrame();
    let n = 0;
    (q(el, '.file-input') as HTMLInputElement).click = () => n++;
    q(el, '.drop-zone').click();
    expect(n).to.equal(1);
  });
});
