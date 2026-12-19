/**
 * A theme switch on <html> cross-fades the colours over --ty-theme-transition.
 * Each component's own short hover transition would restart on every frame of
 * that fade and flicker, so `ty-theme-switching` (tyrell-theme.css) holds them
 * still meanwhile. Themes scoped to another element set the class themselves.
 */
const themeKey = (root: HTMLElement) =>
  `${root.classList.contains('dark')}|${root.getAttribute('data-theme')}|${root.getAttribute('data-ty-theme')}`

const INSTALLED = '__tyThemeSwitchWatch'

/** Installs the watcher once per page. */
export function watchThemeSwitch(): void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || (window as any)[INSTALLED]) return
  (window as any)[INSTALLED] = true
  const root = document.documentElement
  let key = themeKey(root)
  let timer = 0
  let fade = 450
  const release = () => root.classList.remove('ty-theme-switching')
  // Release once the fade (transitions of <html>'s own custom properties, the colour dials) has been quiet
  // for a whole fade duration. Not on a fixed delay or its end events: WebKit keeps starting new dial
  // transitions well after the first ones end, and components released then flicker.
  const holdFor = (ms: number) => {
    clearTimeout(timer)
    timer = window.setTimeout(release, ms)
  }
  root.addEventListener('transitionrun', (e) => {
    if (e.target === root && e.propertyName.startsWith('--') && root.classList.contains('ty-theme-switching')) holdFor(fade + 100)
  })
  // Runs as a microtask: the class lands before the browser restyles for the new theme.
  new MutationObserver(() => {
    const next = themeKey(root)
    if (next === key) return
    key = next
    root.classList.add('ty-theme-switching')
    fade = parseFloat(getComputedStyle(root).getPropertyValue('--ty-theme-transition')) * 1000 || 450
    holdFor(fade + 150)
  }).observe(root, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-ty-theme'] })
}
