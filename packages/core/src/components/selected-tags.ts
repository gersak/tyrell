/**
 * TySelectedOptions - out-of-band dismissible <ty-tag> chips for a picker's selection.
 * Draws the picker's comma-joined `value`, matched to its options by value for
 * labels and flavors (`[value="..."]`). Works with any element exposing `value`
 * and a bubbling `change`. Custom chips come from an optional <template> child,
 * stamped onto cloned nodes (never innerHTML).
 */

import { interpolate } from '../utils/text.js'

/** Minimal shape of a picker this element can drive. */
interface Picker extends HTMLElement {
  value: string
}

/** Split a comma-joined picker value into clean values. */
function parseValues(raw: string): string[] {
  return raw.split(',').map(s => s.trim()).filter(Boolean)
}

export class TySelectedOptions extends HTMLElement {
  static get observedAttributes(): string[] {
    // remove-label: the default chips' × name, {name} (= {label}, as on ty-select) filled in (unset: ty-tag's own)
    return ['for', 'remove-label']
  }

  private _picker: Picker | null = null
  private _onChange = (): void => this.renderChips()
  private _childObserver: MutationObserver | null = null
  private _pickerObserver: MutationObserver | null = null
  private _lastTemplate: HTMLTemplateElement | null = null
  // Our children as of the last render: the template, then the chips.
  private _rendered: Node[] = []

  // While the linked picker's popup is open, chips FREEZE: no re-render, no
  // hide, no style writes — whatever was on screen stays exactly as it is
  // (INVARIANTS.md §1: position-indifferent, and §2 trivially — we never
  // touch our own inline style). The popup is a top-layer <dialog>, so it
  // paints over the chips like any dropdown covers content beneath it. One
  // refresh on close renders the final selection.
  private _pickerOpen = false

  private _onPickerOpen = (): void => {
    this._pickerOpen = true
  }

  private _onPickerClose = (): void => {
    this._pickerOpen = false
    this.renderChips()
  }

  connectedCallback(): void {
    // Chips participate directly in the parent layout (flex gap, wrap, etc.)
    if (!this.style.display) this.style.display = 'contents'
    this.bind()
    this.renderChips()

    // While the page is still parsing, a `for` picker further down doesn't
    // exist yet, and the picker's options may not either. Look again once
    // parsing is done.
    if (document.readyState === 'loading') {
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          if (!this.isConnected) return
          this.bind()
          this.renderChips()
        },
        { once: true },
      )
    }

    // During HTML parsing we connect BEFORE our <template> child is parsed —
    // re-render when it arrives so server-rendered pages get templated chips.
    // A server morph (Datastar, htmx/idiomorph) rewrites our children to the
    // server's HTML, which has the template but no chips, and drops the
    // display we set: put both back. Runs before paint, so the stripped chips
    // never show. Our own render leaves exactly _rendered behind → no loop.
    this._childObserver = new MutationObserver(() => {
      if (!this.style.display) this.style.display = 'contents'
      if (this.template() !== this._lastTemplate || !this.intact()) {
        this.renderChips()
      }
    })
    this._childObserver.observe(this, { childList: true, attributes: true, attributeFilter: ['style'] })
  }

  disconnectedCallback(): void {
    this.unbind()
    this._childObserver?.disconnect()
    this._childObserver = null
  }

  attributeChangedCallback(): void {
    if (!this.isConnected) return
    this.bind()
    this.renderChips()
  }

  /** Resolve the picker: `for` id, else the previous element sibling. */
  private resolvePicker(): Picker | null {
    const id = this.getAttribute('for')
    const el = id
      ? document.getElementById(id)
      : this.previousElementSibling
    return (el as Picker) ?? null
  }

  private bind(): void {
    const next = this.resolvePicker()
    if (next === this._picker) return
    this.unbind()
    this._picker = next
    this._picker?.addEventListener('change', this._onChange)
    this._picker?.addEventListener('open', this._onPickerOpen)
    this._picker?.addEventListener('close', this._onPickerClose)

    // The picker's value attribute, and its options arriving, being renamed
    // or re-flavored (a fetch, a server morph). ty-select reflects every
    // value change to the attribute; `change` covers pickers that don't.
    if (this._picker) {
      // Defined after us: its value means nothing until it upgrades
      const name = this._picker.localName
      if (name.includes('-') && !customElements.get(name)) {
        customElements.whenDefined(name).then(() => { if (this.isConnected) this.renderChips() })
      }
      this._pickerObserver = new MutationObserver(() => this.renderChips())
      this._pickerObserver.observe(this._picker, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['value', 'label', 'flavor'],
      })
    }
  }

  private unbind(): void {
    this._picker?.removeEventListener('change', this._onChange)
    this._picker?.removeEventListener('open', this._onPickerOpen)
    this._picker?.removeEventListener('close', this._onPickerClose)
    this._pickerObserver?.disconnect()
    this._pickerObserver = null
    this._picker = null
    // Don't leave chips frozen if the picker is swapped/removed mid-open.
    this._pickerOpen = false
  }

  private values(): string[] {
    return parseValues(this._picker?.value ?? '')
  }

  /** Children are still exactly what the last render left. */
  private intact(): boolean {
    const kids = this.childNodes
    return kids.length === this._rendered.length && this._rendered.every((n, i) => kids[i] === n)
  }

  /** The optional chip template (direct child only). */
  private template(): HTMLTemplateElement | null {
    return this.querySelector(':scope > template')
  }

  /**
   * Interpolation context for a value: value, label, flavor plus every
   * data-* attribute of the picker's matching option.
   */
  /** The picker's option for a value. */
  private option(value: string): HTMLElement | null {
    return this._picker?.querySelector(`[value="${CSS.escape(value)}"]`) as HTMLElement | null
  }

  private context(value: string): Record<string, string> {
    const opt = this.option(value)
    const ctx: Record<string, string> = {
      value,
      // label attribute wins (native <option label> semantics)
      label: opt?.getAttribute('label') || opt?.textContent?.trim() || value,
      flavor: opt?.getAttribute('flavor') ?? '',
    }
    if (opt) {
      for (const attr of Array.from(opt.attributes)) {
        if (attr.name.startsWith('data-')) ctx[attr.name] = attr.value
      }
    }
    return ctx
  }

  /**
   * The template's blueprint fragment. HTML-parsed templates carry children in
   * .content; framework-rendered ones (DOM-created by React/Replicant/etc.)
   * carry them as regular childNodes — support both.
   */
  private templateSource(template: HTMLTemplateElement): DocumentFragment {
    // Any content node counts — a text-only template ("{label}") is valid.
    if (template.content.hasChildNodes()) return template.content
    const frag = document.createDocumentFragment()
    template.childNodes.forEach(n => frag.appendChild(n.cloneNode(true)))
    return frag
  }

  /**
   * Stamp the template for one value: clone, interpolate placeholders in
   * attributes and text nodes, wire dismiss. Attribute values that were a
   * single unresolved placeholder are removed (e.g. flavor="{flavor}" with
   * no flavor on the option).
   */
  private stampTemplate(template: HTMLTemplateElement, value: string): DocumentFragment {
    const ctx = this.context(value)
    const clone = this.templateSource(template).cloneNode(true) as DocumentFragment

    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent?.includes('{')) {
          node.textContent = interpolate(node.textContent, ctx)
        }
      } else {
        const el = node as Element
        for (const attr of Array.from(el.attributes)) {
          if (!attr.value.includes('{')) continue
          const resolved = interpolate(attr.value, ctx)
          // Single-placeholder attribute that is empty OR unresolved → drop it
          // (e.g. flavor="{flavor}" with no flavor, name="{data-icon}" with no data-icon)
          if (/^\{[\w-]+\}$/.test(attr.value) && (resolved === '' || resolved === attr.value)) {
            el.removeAttribute(attr.name)
          } else {
            el.setAttribute(attr.name, resolved)
          }
        }
      }
    }

    // Dismiss anywhere inside the stamped chip deselects this value
    for (const el of Array.from(clone.children)) {
      el.addEventListener('dismiss', (e) => {
        e.stopPropagation()
        this.deselect(value)
      })
    }
    return clone
  }

  /**
   * Default chip when no template is provided: the option's own content,
   * cloned, so a rich option makes a rich chip. An explicit `label` on the
   * option replaces it with that text; a <template> child replaces it entirely.
   */
  private defaultChip(value: string): HTMLElement {
    const ctx = this.context(value)
    const opt = this.option(value)
    const tag = document.createElement('ty-tag')
    tag.setAttribute('value', value)
    tag.setAttribute('dismissible', 'true')
    if (ctx.flavor) tag.setAttribute('flavor', ctx.flavor)
    const removeLabel = this.getAttribute('remove-label')
    if (removeLabel != null) tag.setAttribute('remove-label', interpolate(removeLabel, { ...ctx, name: ctx.label }))
    if (opt && !opt.hasAttribute('label') && opt.hasChildNodes()) {
      opt.childNodes.forEach(n => tag.appendChild(n.cloneNode(true)))
    } else {
      tag.textContent = ctx.label
    }
    tag.addEventListener('dismiss', () => this.deselect(value))
    return tag
  }

  private renderChips(): void {
    // Frozen while the picker's popup is open — the selection may churn as
    // the user picks, but the chip row must not move/grow under the popup.
    // _onPickerClose renders the final state.
    if (this._pickerOpen) return

    const template = this.template()
    this._lastTemplate = template

    if (!this._picker) {
      this._rendered = template ? [template] : []
      this.replaceChildren(...this._rendered)
      return
    }

    const frag = document.createDocumentFragment()
    // Template survives re-renders - it is part of our light DOM
    if (template) frag.appendChild(template)
    for (const value of this.values()) {
      frag.appendChild(template ? this.stampTemplate(template, value) : this.defaultChip(value))
    }
    this._rendered = Array.from(frag.childNodes)
    this.replaceChildren(frag)
  }

  /** Remove a value from the picker; picker re-emits change → chips re-render. */
  private deselect(value: string): void {
    if (!this._picker) return
    const picker = this._picker as Picker & { deselectValue?: (v: string) => void }
    if (typeof picker.deselectValue === 'function') {
      // ty-select path — fires a proper change event (chips re-render via listener)
      picker.deselectValue(value)
    } else {
      // Generic picker fallback — value setters usually don't emit change
      picker.value = this.values().filter(v => v !== value).join(',')
      this.renderChips()
    }
  }
}

if (!customElements.get('ty-selected-options')) {
  customElements.define('ty-selected-options', TySelectedOptions)
}

// Original tag name — kept working indefinitely. A constructor can only
// register once, hence the subclass (see ty-modal/ty-dialog for precedent).
if (!customElements.get('ty-selected-tags')) {
  customElements.define('ty-selected-tags', class TySelectedTags extends TySelectedOptions { })
}
