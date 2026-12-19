import { expect, aTimeout } from '@open-wc/testing';
import {
  registerIcons, getIcon, hasIcon, getIconNames, clearIcons,
  getCachedIcon, getCacheInfo, addWatcher, removeWatcher,
} from '../lib/utils/icon-registry.js';
import { setLoaderSvg, getLoaderSvg, resetLoaderSvg } from '../lib/utils/loader-registry.js';
import { VERSION } from '../lib/version.js';

const CACHE = `ty-icons-v${VERSION}`;
const BASE = 'https://ty-icons.local/';
/** requestIdleCallback can take a while in a busy headless tab. */
const idle = () => new Promise((r) => requestIdleCallback(() => r(null), { timeout: 200 })).then(() => aTimeout(5));

async function quiet<T>(fn: () => Promise<T>): Promise<{ result: T; warned: string[] }> {
  const warned: string[] = [];
  const orig = console.warn;
  console.warn = (...a: unknown[]) => { warned.push(a.map(String).join(' ')); };
  try { return { result: await fn(), warned }; } finally { console.warn = orig; }
}

describe('cov loader-registry', () => {
  afterEach(() => resetLoaderSvg());

  it('default → custom → blank falls back → reset', () => {
    const def = getLoaderSvg();
    expect(def).to.include('<svg');
    setLoaderSvg('<svg id="mine"></svg>');
    expect(getLoaderSvg()).to.equal('<svg id="mine"></svg>');
    setLoaderSvg('   ');
    expect(getLoaderSvg()).to.equal(def);
    setLoaderSvg('<svg id="mine"></svg>');
    resetLoaderSvg();
    expect(getLoaderSvg()).to.equal(def);
  });
});

describe('cov icon-registry — memory + watchers', () => {
  afterEach(async () => { await clearIcons(); await idle(); });

  it('register / get / has / names', () => {
    registerIcons({ a: '<svg id="a"/>', b: '<svg id="b"/>' });
    expect(getIcon('a')).to.equal('<svg id="a"/>');
    expect(hasIcon('b')).to.equal(true);
    expect(hasIcon('zzz')).to.equal(false);
    expect(getIconNames()).to.have.members(['a', 'b']);
  });

  it('registering nothing schedules no notification', async () => {
    let calls = 0;
    addWatcher('w-empty', null as any, () => calls++);
    registerIcons({});
    await idle();
    removeWatcher('w-empty');
    expect(calls).to.equal(0);
  });

  it('a named watcher hears only its icon; an unnamed one hears every batch; batches coalesce', async () => {
    const named: string[][] = [];
    const all: string[][] = [];
    addWatcher('w-named', 'star', (s: Set<string>) => named.push([...s]));
    addWatcher('w-all', '', (s: Set<string>) => all.push([...s].sort()));
    registerIcons({ moon: '<svg/>' });
    registerIcons({ star: '<svg/>' }); // same tick → one batch
    await idle();
    expect(named).to.deep.equal([['star']]);
    expect(all).to.deep.equal([['moon', 'star']]);
    registerIcons({ sun: '<svg/>' });
    await idle();
    expect(named.length, 'not its icon').to.equal(1);
    removeWatcher('w-named');
    removeWatcher('w-all');
    registerIcons({ star: '<svg/>' });
    await idle();
    expect(named.length).to.equal(1);
  });

  it('without requestIdleCallback it falls back to setTimeout', async () => {
    const ric = (window as any).requestIdleCallback;
    let heard = 0;
    addWatcher('w-fallback', 'x1', () => heard++);
    try {
      // typeof check runs per call: make the global look absent
      Object.defineProperty(window, 'requestIdleCallback', { value: undefined, configurable: true, writable: true });
      registerIcons({ x1: '<svg/>' });
      await aTimeout(20);
    } finally {
      Object.defineProperty(window, 'requestIdleCallback', { value: ric, configurable: true, writable: true });
      removeWatcher('w-fallback');
    }
    expect(heard).to.equal(1);
  });

  // Was: coalescing "cancelled" the idle callback with clearTimeout (a no-op
  // for idle ids). Now a queued flush is reused instead of rescheduled.
  it('coalescing in one tick schedules a single idle callback', async () => {
    const orig = window.requestIdleCallback;
    let scheduled = 0;
    const heard: string[][] = [];
    addWatcher('w-coalesce', '', (s: Set<string>) => heard.push([...s].sort()));
    window.requestIdleCallback = ((cb: IdleRequestCallback, o?: IdleRequestOptions) => { scheduled++; return orig(cb, o); }) as any;
    try {
      registerIcons({ c1: '<svg/>' });
      registerIcons({ c2: '<svg/>' });
    } finally {
      window.requestIdleCallback = orig;
    }
    await idle();
    removeWatcher('w-coalesce');
    expect(scheduled).to.equal(1);
    expect(heard).to.deep.equal([['c1', 'c2']]);
  });

  it('clearIcons empties the registry and notifies watchers of every removed name', async () => {
    registerIcons({ p: '<svg/>', q: '<svg/>' });
    await idle();
    const heard: string[][] = [];
    addWatcher('w-clear', '', (s: Set<string>) => heard.push([...s].sort()));
    await clearIcons();
    await idle();
    removeWatcher('w-clear');
    expect(getIconNames()).to.deep.equal([]);
    expect(heard).to.deep.equal([['p', 'q']]);
  });
});

describe('cov icon-registry — Cache Storage', () => {
  before(async () => {
    // An old-version cache that the first read must clean up.
    await caches.open('ty-icons-v0.0.0-old');
    await caches.open('unrelated-cache');
  });
  after(async () => {
    await caches.delete(CACHE);
    await caches.delete('unrelated-cache');
  });

  it('first read clears old ty-icons-v* caches only, and a miss returns null', async () => {
    const { result, warned } = await quiet(() => getCachedIcon('nope'));
    expect(result).to.equal(null);
    expect(warned).to.deep.equal([]);
    const names = await caches.keys();
    expect(names).not.to.include('ty-icons-v0.0.0-old');
    expect(names).to.include('unrelated-cache');
  });

  it('a hit returns the stored svg; concurrent reads share one promise', async () => {
    const c = await caches.open(CACHE);
    await c.put(`${BASE}heart`, new Response('<svg id="heart"/>'));
    const [a, b] = await Promise.all([getCachedIcon('heart'), getCachedIcon('heart')]);
    expect([a, b]).to.deep.equal(['<svg id="heart"/>', '<svg id="heart"/>']);
    expect(await getCachedIcon('heart'), 'a later read reads again').to.equal('<svg id="heart"/>');
  });

  it('getCacheInfo counts cached icons', async () => {
    const info: any = await getCacheInfo();
    expect(info.version).to.equal(VERSION);
    expect(info.cacheName).to.equal(CACHE);
    expect(info.available).to.equal(true);
    expect(info.iconCount).to.equal(1);
  });

  it('clearIcons deletes the cache, then the next read re-runs old-cache cleanup', async () => {
    await clearIcons();
    expect(await caches.has(CACHE)).to.equal(false);
    await caches.open('ty-icons-v0.0.1-old');
    await getCachedIcon('anything');
    expect(await caches.has('ty-icons-v0.0.1-old')).to.equal(false);
  });

  describe('Cache Storage failures are warned, never thrown', () => {
    let restore: () => void;
    const breakCaches = (patch: Partial<CacheStorage>) => {
      const proto = Object.getPrototypeOf(caches);
      const saved: [string, PropertyDescriptor | undefined][] = [];
      for (const [k, v] of Object.entries(patch)) {
        saved.push([k, Object.getOwnPropertyDescriptor(caches, k)]);
        Object.defineProperty(caches, k, { value: v, configurable: true });
      }
      restore = () => {
        for (const [k, d] of saved) {
          if (d) Object.defineProperty(caches, k, d);
          else delete (caches as any)[k];
        }
        void proto;
      };
    };
    afterEach(() => restore?.());

    it('read failure → null + warning', async () => {
      breakCaches({ open: () => Promise.reject(new Error('quota')) } as any);
      const { result, warned } = await quiet(() => getCachedIcon('boom'));
      expect(result).to.equal(null);
      expect(warned.some((w) => w.includes('Failed to read icon "boom"'))).to.equal(true);
    });

    it('cache info failure → base info + warning', async () => {
      breakCaches({ open: () => Promise.reject(new Error('quota')) } as any);
      const { result, warned } = await quiet(() => getCacheInfo());
      expect((result as any).iconCount).to.equal(undefined);
      expect((result as any).available).to.equal(true);
      expect(warned.some((w) => w.includes('Failed to get cache info'))).to.equal(true);
    });

    it('clear failure → registry still cleared + warning', async () => {
      registerIcons({ k: '<svg/>' });
      breakCaches({ delete: () => Promise.reject(new Error('nope')) } as any);
      const { warned } = await quiet(() => clearIcons());
      expect(hasIcon('k')).to.equal(false);
      expect(warned.some((w) => w.includes('Failed to clear icon cache'))).to.equal(true);
    });

    it('old-cache cleanup failure → warning, read still answers', async () => {
      await clearIcons(); // re-arms the one-time cleanup
      breakCaches({ keys: () => Promise.reject(new Error('nope')) } as any);
      const { result, warned } = await quiet(() => getCachedIcon('z'));
      expect(result).to.equal(null);
      expect(warned.some((w) => w.includes('Failed to clear old caches'))).to.equal(true);
    });
  });

  describe('no Cache Storage (insecure context)', () => {
    let desc: PropertyDescriptor | undefined;
    let owner: any;
    before(() => {
      owner = Object.prototype.hasOwnProperty.call(window, 'caches') ? window : Object.getPrototypeOf(window);
      while (owner && !Object.prototype.hasOwnProperty.call(owner, 'caches')) owner = Object.getPrototypeOf(owner);
      desc = Object.getOwnPropertyDescriptor(owner, 'caches');
      delete owner.caches;
    });
    after(() => { if (desc) Object.defineProperty(owner, 'caches', desc); });

    it('is really absent', () => {
      expect('caches' in window).to.equal(false);
    });

    it('getCacheInfo reports unavailable; clearIcons / getCachedIcon still work', async () => {
      const info: any = await getCacheInfo();
      expect(info.available).to.equal(false);
      registerIcons({ m: '<svg/>' });
      await clearIcons();
      expect(hasIcon('m')).to.equal(false);
      const { result } = await quiet(() => getCachedIcon('m'));
      expect(result).to.equal(null);
    });
  });
});
