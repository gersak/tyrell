#!/usr/bin/env node
/**
 * Stop: check the UI files Claude wrote since the last check (recorded by
 * track.mjs) for hand-rolled controls, raw colors and removed Tyrell API, and
 * hand the findings back to Claude (exit 2) once per turn. Never looks at
 * files another session, the user or a sync tool changed. Skips what
 * lintSkipper() rules out (TYRELL_LINT=off, .tyrell.json, dot-directories)
 * and lines carrying `tyrell-ignore`. Runs only in sessions where
 * session-start found Tyrell.
 */
import { extname, relative } from 'node:path'
import { duplicateIds, lintSkipper, loadSession, readInput, readText, takeTouched } from './common.mjs'

const MAX_SHOWN = 40
const CONTROL = '(?:btn|pill|chip|badge|seg|segmented|drawer)'
const CONTROL_CLASS = new RegExp(`^${CONTROL}(?:-[\\w-]+)?$`)
const CSS_CONTROL = new RegExp(`(?<![\\w-])\\.(${CONTROL}(?:-[\\w-]+)?)(?![\\w-])`)
const TW_COLOR = /(?<![\w-])((?:bg|text|border|ring|fill|stroke|from|via|to|divide|outline|decoration|placeholder|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|[1-9]00|950)|(?:bg|text|border)-(?:black|white))(?![\w-])/
const RAW_COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/
const KIND = {
  css: /^\.(css|scss|less)$/,
  clj: /^\.(clj|cljs|cljc)$/,
  markup: /^\.(html?|vue|svelte|templ|erb|heex|eex|php|twig|hbs|njk|liquid|jinja2?|[jt]sx|[cm]?[jt]s|go|py)$/,
}

const kindOf = (file) => {
  const ext = extname(file).toLowerCase()
  return Object.keys(KIND).find((k) => KIND[k].test(ext)) || null
}

function classTokens(line, kind) {
  const tokens = []
  if (kind === 'clj') {
    for (const m of line.matchAll(/:[a-z][\w-]*((?:\.[\w-]+)+)/g)) tokens.push(...m[1].split('.').filter(Boolean))
    for (const m of line.matchAll(/:class\s+(?:\[([^\]]*)\]|"([^"]*)")/g)) {
      tokens.push(...(m[1] || m[2]).replace(/[":]/g, ' ').split(/\s+/).filter(Boolean))
    }
  } else {
    for (const m of line.matchAll(/class(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`])/g)) {
      tokens.push(...(m[1] ?? m[2] ?? m[3]).split(/\s+/).filter(Boolean))
    }
  }
  return tokens
}

function lintLine(line, kind) {
  const found = []
  const hit = (msg) => found.push(msg)

  // Hand-rolled controls
  if (kind === 'css' || /\{\s*$|\{[^}]*:/.test(line)) {
    const m = line.match(CSS_CONTROL)
    if (m && (kind === 'css' || new RegExp(`\\.${m[1]}[^{;]*\\{`).test(line))) {
      hit(`hand-rolled control CSS .${m[1]}: use the Tyrell component (ty-button, ty-tag, ty-select trigger, ty-modal)`)
    }
  }
  const classes = [...new Set(classTokens(line, kind).filter((t) => CONTROL_CLASS.test(t)))]
  if (classes.length) hit(`hand-rolled control class ${classes.map((c) => `"${c}"`).join(', ')}: use the Tyrell component (ty-button, ty-tag, ty-select trigger, ty-modal)`)
  if (kind === 'clj') {
    for (const m of line.matchAll(/\[:(button|select|dialog|textarea|input)(?=[\s.#\]{])/g)) {
      const attrs = line.slice(m.index, m.index + 80)
      if (m[1] === 'input' && /"hidden"|:hidden/.test(attrs)) continue
      hit(`native [:${m[1]}]: use the ty-* component (ty-button, ty-select, ty-modal, ty-textarea, ty-input)`)
    }
  } else if (kind === 'markup') {
    const m = line.match(/<(button|select|dialog|textarea)(?=[\s>/])/)
    if (m) hit(`native <${m[1]}>: use the ty-* component (ty-button, ty-select, ty-modal, ty-textarea)`)
    if (/<input(?=[\s>/])(?![^>]*type\s*=\s*["']?hidden)/.test(line)) hit('native <input>: use ty-input / ty-checkbox / ty-radio / ty-file-upload')
    const c = line.match(/createElement\(\s*['"](button|select|dialog|textarea|input)['"]/)
    if (c) hit(`createElement('${c[1]}'): use the ty-* component`)
  }

  // Colors
  if (kind !== 'css') {
    const tw = line.match(TW_COLOR)
    if (tw) hit(`Tailwind color class ${tw[1]}: colors come from Tyrell classes (ty-text-*, ty-bg-*, ty-border-*)`)
    if (/style\s*=\s*["'{][^"'}]*(?:color|background|border|fill|stroke)[\w-]*\s*:\s*[^;"'}]*(?:#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\()/.test(line) ||
        /:style\s*\{[^}]*:(?:color|background[\w-]*|border[\w-]*)\s+"(?:#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\()/.test(line)) {
      hit('raw color in an inline style: use Tyrell color classes')
    }
    if (/(?<![\w-])divide-[xy](?![\w-])/.test(line)) hit('Tailwind divide-x/y: use ty-divide-x / ty-divide-y')
  } else {
    // Declarations only; custom properties (--x: #...) are how a theme is set, so they pass.
    for (const d of line.matchAll(/(?:^|[{;\s])(color|background(?:-color)?|border(?:-(?:top|right|bottom|left))?(?:-color)?|outline(?:-color)?|fill|stroke|caret-color|accent-color|text-decoration-color)\s*:\s*([^;}]*)/g)) {
      if (RAW_COLOR.test(d[2]) && !d[2].includes('var(')) {
        hit(`raw color in ${d[1]}: use Tyrell tokens/classes; theme with --ty-primary-seed or a custom flavor`)
        break
      }
    }
  }

  // Removed or misremembered API
  const flavor = line.match(/flavor\s*=\s*["'](info|secondary|accent)["']|:flavor\s+[":](info|secondary|accent)|(?<![\w-])ty-(?:text|bg|border)-(info|secondary|accent)(?![\w])/)
  if (flavor) hit(`no flavor "${flavor[1] || flavor[2] || flavor[3]}": flavors are primary, success, danger, warning, neutral`)
  const removed = line.match(/<ty-(dropdown|multiselect)\b|:ty-(dropdown|multiselect)\b/)
  if (removed) hit(`ty-${removed[1] || removed[2]} was removed: use ty-select`)
  if (/import\s*\*\s*as\s+\w+\s+from\s+["']tyrell-components\/icons\//.test(line)) hit('namespace icon import ships every icon: import the icons you use by name')
  return found
}

try {
  const input = await readInput()
  const state = loadSession(input.session_id)
  // stop_hook_active: Claude is already answering this hook's findings; one round per turn.
  if (state && !input.stop_hook_active) {
    const skip = lintSkipper()
    const findings = []
    for (const file of takeTouched(input.session_id)) {
      const kind = kindOf(file)
      if (!kind || /\.min\.|[\\/](vendor|dist|build|target|node_modules|cljs-runtime)[\\/]/.test(file) || skip(file)) continue
      const text = readText(file, 300 * 1024)
      if (!text) continue
      text.split('\n').forEach((line, i) => {
        if (line.includes('tyrell-ignore')) return
        for (const msg of lintLine(line, kind)) findings.push({ file, line: i + 1, msg, src: line.trim().slice(0, 90) })
      })
      // A ty-tab / ty-step id repeated on the element inside it is the usual way this happens.
      if (/\.html?$/i.test(file)) {
        const lines = text.split('\n')
        for (const d of duplicateIds(text)) {
          if (!lines[d.line - 1].includes('tyrell-ignore')) findings.push({ file, line: d.line, msg: `id "${d.id}" is already used in this file: an id is used once (a ty-tab or ty-step id must not repeat on an element inside it)`, src: lines[d.line - 1].trim().slice(0, 90) })
        }
      }
    }

    if (findings.length) {
      let out = `Tyrell lint: ${findings.length} issue(s) in files you changed this turn (the Tyrell rules card explains each).\n`
      let last = null
      for (const f of findings.slice(0, MAX_SHOWN)) {
        if (f.file !== last) { out += `${relative(state.root, f.file)}\n`; last = f.file }
        out += `  ${f.line}: ${f.msg}\n      ${f.src}\n`
      }
      if (findings.length > MAX_SHOWN) out += `…and ${findings.length - MAX_SHOWN} more.\n`
      out += 'Fix them, or keep a line on purpose with a `tyrell-ignore` comment on it. A part of the project that deliberately does not use Tyrell goes in a `.tyrell.json` "ignore" list (ask the user first).\n'
      process.stderr.write(out)
      process.exit(2)
    }
  }
} catch {
  // A lint failure must never trap Claude in a turn.
}
process.exit(0)
