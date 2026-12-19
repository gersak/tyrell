/**
 * Built-in text props (copyLabel, stepCountLabel, ...) as the element's
 * kebab-case attributes (copy-label, step-count-label); unset ones are left out.
 */
export function textAttrs(props: Record<string, string | undefined>): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const [name, value] of Object.entries(props)) {
    if (value != null) attrs[name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)] = value;
  }
  return attrs;
}
