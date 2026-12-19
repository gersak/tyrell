/**
 * Built-in UI text (button names, status lines, screen-reader text): every
 * string a component shows on its own can be replaced by an attribute, so a
 * page in another language has no English left in it. Each component keeps
 * a table of `attribute → English default`; {placeholders} are filled in.
 */
export type Texts = Record<string, string>

/** Replace {key} placeholders from vars; unknown keys are left as-is. */
export function interpolate(text: string, vars: Record<string, string | number> = {}): string {
  return text.replace(/\{([\w-]+)\}/g, (match, key) => {
    const v = Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : undefined
    return v == null ? match : String(v)
  })
}

/** The element's text for `name`: its attribute, else the English default. */
export function text(el: Element, defaults: Texts, name: string, vars?: Record<string, string | number>): string {
  return interpolate(el.getAttribute(name) ?? defaults[name], vars)
}

/** TyComponent `properties` entries for the text attributes (observed, re-render on change). */
export function textConfig(defaults: Texts) {
  return Object.fromEntries(Object.entries(defaults).map(([name, value]) => [name, { type: 'string' as const, visual: true, default: value }]))
}

/** camelCase accessors (`copyLabel` for copy-label) that read and write the attributes. */
export function textProperties(ctor: { prototype: object }, defaults: Texts): void {
  for (const name of Object.keys(defaults)) {
    const prop = name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    if (prop in ctor.prototype) continue
    Object.defineProperty(ctor.prototype, prop, {
      configurable: true,
      get(this: Element) { return this.getAttribute(name) ?? defaults[name] },
      set(this: Element, v: string | null | undefined) {
        if (v == null) this.removeAttribute(name)
        else this.setAttribute(name, String(v))
      },
    })
  }
}

/** Pass text attributes on to an inner element (set or removed, as on `from`). */
export function copyAttributes(from: Element, to: Element, names: string[]): void {
  for (const name of names) {
    const v = from.getAttribute(name)
    if (v == null) to.removeAttribute(name)
    else if (to.getAttribute(name) !== v) to.setAttribute(name, v)
  }
}
