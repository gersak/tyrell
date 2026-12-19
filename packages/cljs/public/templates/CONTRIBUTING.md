# Sharing a template

Templates here are references: pages people and coding agents read to see how a screen comes together with Tyrell components. They are not starter kits to copy whole.

## What a template is

- One folder, `community/<your-template>/`, with an `index.html`. Everything the page needs is in that file: markup, a `<style>` block, a `<script type="module">` block.
- Tyrell loaded from the CDN (`tyrell-components`, the same `<link>`/`<script>` tags the official templates use). No build step, no framework, no npm install.
- Tyrell components for every control: buttons, inputs, selects, checkboxes, popups, modals, tabs, tooltips. Plain CSS only for what Tyrell leaves to you (layout, cards, tables, menus, accordions).
- Colors only from `--ty-*` tokens (`var(--ty-text)`, `var(--ty-surface-elevated)`, `ty-text-primary`, …). Your brand goes in the theme seeds (`--ty-primary-seed`, `--ty-neutral-hue`, …), never as hex in rules.
- Works in light and dark (`html.dark`), and at 390px wide with no sideways scroll. A side navigation becomes a header strip with the current section and a menu button that opens the sections in a `ty-modal` drawer (see `ledger/`), not a strip that scrolls.
- Every `id` is used once, including a `ty-tab` or `ty-step` id and the element inside it.
- Icons: `<ty-icon name="…">` with Lucide names, registered by an `icons.js` next to your page. Run `node scripts/template-icons.mjs` from `packages/cljs` to generate it.
- No analytics, trackers, or third-party scripts. Web fonts are fine.
- Made-up data only: no real people, companies, or customer records.

## Adding it

1. Add the folder under `packages/cljs/public/templates/community/`.
2. Add an entry to `templates.json`:

   ```json
   {
     "id": "your-template",
     "name": "Your template",
     "path": "community/your-template/index.html",
     "description": "One sentence: what the page is and the patterns it shows.",
     "tags": ["Up to", "three tags"],
     "author": "Your name",
     "authorUrl": "https://github.com/you",
     "official": false,
     "components": ["ty-button", "ty-icon", "…"],
     "patterns": ["kanban", "row menu", "…"]
   }
   ```

   `components` is every `ty-*` tag the page uses, `patterns` the screen pieces it shows. Agents use both to find the page that shows what they need. The gallery's search looks through the name, description, tags, `components` and `patterns`, and shows one filter button per tag, so reuse a tag the gallery already has ("Dark first", "Admin", "RTL") before inventing one.

3. Check it in the gallery: `npm run dev:site` in `packages/cljs`, then open `http://localhost:8010/templates/index.html`.
4. Run `npm run thumbs <id>` in `packages/core`. It renders your template in light and dark and writes `thumbs/<id>-light.webp` and `thumbs/<id>-dark.webp`, which the gallery shows. Commit both. If you leave them out, a workflow renders them after your pull request is merged (the gallery shows no image for a few minutes).
5. Run `npm run test:templates` in `packages/core`. It loads every template in `templates.json` on desktop and at 390px and fails on page errors, unknown `ty-*` tags, unregistered icons and sideways scroll. For official templates it also checks that `components` matches the markup, that each one shows the everyday set (button, icon, tag, input, popup, tooltip, modal, tabs, scroll container, sortable) and that together they show every public component.
6. Open a pull request with a screenshot in light and dark.
