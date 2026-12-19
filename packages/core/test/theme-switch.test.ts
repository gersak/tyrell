import { expect, aTimeout } from '@open-wc/testing';
import '../lib/components/button.js';

describe('theme switch on <html>', () => {
  const root = document.documentElement;
  const tick = () => new Promise((r) => queueMicrotask(() => r(null)));
  afterEach(() => { root.classList.remove('dark'); root.removeAttribute('data-theme'); root.style.removeProperty('--ty-theme-transition'); });

  it('holds component transitions still for the cross-fade, then releases them', async () => {
    root.style.setProperty('--ty-theme-transition', '0.05s');
    root.classList.add('dark');
    await tick();
    expect(root.classList.contains('ty-theme-switching'), 'set before the next frame').to.equal(true);
    await aTimeout(300);
    expect(root.classList.contains('ty-theme-switching'), 'released').to.equal(false);
    root.setAttribute('data-theme', 'dark');
    await tick();
    expect(root.classList.contains('ty-theme-switching'), 'data-theme too').to.equal(true);
    await aTimeout(300);
  });

  it('ignores other class changes', async () => {
    // the cleanup above was itself a theme switch: wait it out
    await aTimeout(800);
    expect(root.classList.contains('ty-theme-switching')).to.equal(false);
    root.classList.add('some-app-class');
    await tick();
    expect(root.classList.contains('ty-theme-switching')).to.equal(false);
    root.classList.remove('some-app-class');
  });
});
