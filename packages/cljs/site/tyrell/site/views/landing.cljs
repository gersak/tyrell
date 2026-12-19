(ns tyrell.site.views.landing
  (:require
   [tyrell.router :as router]
   [tyrell.site.docs.common :as common]
   [tyrell.site.docs.quickstart :as quickstart]
   [tyrell.site.state :as state]
   [tyrell.site.versions :as versions]))

(defn- go!
  "Navigate to a docs route and scroll the main pane back to the top."
  [route-id]
  (router/navigate! route-id)
  (when-let [main-element (.querySelector js/document "main.overflow-auto")]
    (.scrollTo main-element #js {:top 0 :behavior "smooth"})))

(defn- kicker [text]
  [:p.text-xs.font-semibold.ty-text-primary {:style {:letter-spacing "0.12em"}} text])

(defn- section-heading [text]
  [:h2.ty-text++.font-bold
   {:style {:font-size "clamp(1.75rem, 3vw, 2.5rem)"
            :line-height "1.1"
            :letter-spacing "-0.03em"}}
   text])

(defn- band
  "Full-bleed section: the background runs edge to edge, the content keeps
   the page column."
  [attrs & children]
  [:div attrs
   (into [:div.mx-auto.px-4.sm:px-6.lg:px-8 {:style {:max-width "1280px"}}]
         children)])

;; The CTA's three ways in. The CDN line copies all three tags: the script
;; alone renders unstyled components.
(def ^:private install-routes
  [["globe" "Any page · CDN" quickstart/cdn-tags]
   ["package" "React, Vue, Svelte · npm" "npm i tyrell-components"]
   ["braces" "ClojureScript · Clojars" (str "dev.gersak/tyrell {:mvn/version \"" versions/TYRELL_VERSION "\"}")]])

(defn- install-command []
  [:ty-copy {:value "npm i tyrell-components" :format "code"}])

(def ^:private ink-button
  "Near-black primary action built from theme tokens, so it inverts in dark mode."
  {:--ty-button-bg "var(--ty-text-strong)"
   :--ty-button-bg-hover "var(--ty-text-bold)"
   :--ty-button-color "var(--ty-surface-canvas)"})

;; ---------------------------------------------------------------------------
;; Starters (the pages under /templates, shown live)
;; ---------------------------------------------------------------------------

(defn- templates-url [path]
  ;; Static pages outside the router, so plain URLs with the router base.
  (router/maybe-add-base (:base @router/*router*) (str "/templates/" path)))

(defonce ^:private starters-requested? (atom false))

(defn- starters
  "The gallery's own list (templates.json), fetched once, so the landing
   never drifts from it. Empty until it arrives."
  []
  (when (compare-and-set! starters-requested? false true)
    (-> (js/fetch (templates-url "templates.json"))
        (.then #(.json %))
        (.then #(swap! state/state assoc :landing-starters
                       (filterv :official (:templates (js->clj % :keywordize-keys true)))))))
  (:landing-starters @state/state))

(defn- fit-starter!
  "A starter is laid out for a real viewport, so its iframe keeps one and is
   scaled to the box: 1440 wide, or a 390 phone when CSS makes the box portrait."
  [{^js box :replicant/node life-cycle :replicant/life-cycle}]
  (let [^js frame (.querySelector box "iframe")
        theme! #(some-> (.-contentDocument frame) .-documentElement .-classList
                        (.toggle "dark" (= "dark" (.. box -dataset -theme))))]
    (when (= life-cycle :replicant.life-cycle/mount)
      (.addEventListener frame "load"
                         (fn []
                           (theme!)
                           (.add (.-classList frame) "is-ready")
                           ;; Chromium paints backdrop-filter wrong inside a scaled iframe.
                           (when-let [doc (.-contentDocument frame)]
                             (let [style (.createElement doc "style")]
                               (set! (.-textContent style) "* { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }")
                               (.append (.-head doc) style)))))
      (.observe (js/ResizeObserver.
                 (fn [entries]
                   (let [rect (.-contentRect (aget entries 0))
                         w (.-width rect)
                         h (.-height rect)
                         vw (if (> h w) 390 1440)]
                     (when (pos? w)
                       (set! (.. frame -style -width) (str vw "px"))
                       (set! (.. frame -style -height) (str (* vw (/ h w)) "px"))
                       (set! (.. frame -style -transform) (str "scale(" (/ w vw) ")"))))))
                box))
    ;; Follows the site's theme switch: :data-theme changes, this runs again.
    (theme!)))

(defn- starter-frame
  "One starter in a scaled iframe. `live?` lets the visitor use it."
  [{:keys [id name path]} live?]
  [:div.starter-box
   {:replicant/key id
    :data-live (when live? "")
    :data-theme (:theme @state/state)
    :replicant/on-render fit-starter!}
   [:iframe {:src (templates-url path)
             :title (str name " starter")
             :tabindex (when-not live? "-1")
             :aria-hidden (when-not live? "true")}]])

(defn- starter-still
  "A starter as its pre-rendered thumbnail (templates/thumbs), for the hero."
  [{:keys [id name]}]
  [:div.starter-box {:replicant/key id}
   [:img {:src (templates-url (str "thumbs/" id "-" (if (= "dark" (:theme @state/state)) "dark" "light") ".webp"))
          :alt (str name " starter")
          :decoding "async"
          :style {:width "100%" :height "100%" :object-fit "cover" :object-position "top left" :display "block"}}]])

(defonce ^:private fan-timer
  ;; The hero's two cards walk through the starters. Still for reduced motion.
  (when-not (.-matches (js/matchMedia "(prefers-reduced-motion: reduce)"))
    (js/setInterval #(when-not (.-hidden js/document) (swap! state/state update :landing-fan (fnil inc 0)))
                    7000)))

(defn- starter-fan
  "Hero: two starters overlapped, each a link to its full-size view. They
   change every few seconds."
  []
  fan-timer
  (let [all (starters)
        n (count all)
        t (:landing-fan @state/state 0)]
    [:div.relative {:style {:aspect-ratio "16 / 12.5"}}
     ;; One card changes per tick, back then front; the offset keeps them apart.
     (for [[i pos] [[(+ (quot t 2) 5) {:top 0 :right 0 :transform "rotate(1.5deg)"}]
                    [(quot (inc t) 2) {:bottom 0 :left 0 :transform "rotate(-1.5deg)"}]]
           :when (pos? n)
           :let [{:keys [id] :as starter} (nth all (mod i n))]]
       [:a.absolute.block.rounded-xl.border.ty-border.overflow-hidden
        {:replicant/key id
         :href (templates-url (str "view.html?t=" id))
         :aria-label (str (:name starter) " starter")
         :style (merge {:width "86%"
                        :box-shadow "0 24px 48px -16px rgb(0 0 0 / 0.28), 0 2px 6px rgb(0 0 0 / 0.06)"}
                       pos)}
        (starter-still starter)])]))

(declare primitive-count)

(defonce ^:private templates-chip-css
  ;; Light-DOM CSS for the Templates chip and the starter previews (keyframes and
  ;; media queries can't be inline styles). Installed once.
  (let [el (.createElement js/document "style")]
    (set! (.-textContent el) "
.tpl-chip {
  /* Tyrell orange, not the content primary: the chip is site chrome. */
  --brand: var(--tyrell-brand);
  --glow: color-mix(in oklch, var(--brand) 35%, transparent);
  position: relative;
  background:
    linear-gradient(var(--ty-surface-elevated), var(--ty-surface-elevated)) padding-box,
    linear-gradient(120deg, var(--brand), color-mix(in oklch, var(--brand) 25%, var(--ty-border)) 60%, var(--brand)) border-box;
  border: 1.5px solid transparent;
  animation: tpl-glow 2.8s ease-in-out infinite;
  transition: transform .2s cubic-bezier(.2,.7,.2,1), box-shadow .2s;
}
.tpl-chip:hover { transform: translateY(-1px); animation-play-state: paused; box-shadow: 0 6px 24px -6px var(--glow), 0 0 0 4px color-mix(in oklch, var(--brand) 12%, transparent); }
.tpl-chip .tpl-arrow { transition: transform .2s cubic-bezier(.2,.7,.2,1); }
.tpl-chip:hover .tpl-arrow { transform: translateX(3px); }
.tpl-dot { position: relative; width: 8px; height: 8px; border-radius: 999px; background: white; }
.tpl-dot::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: inherit; animation: tpl-ping 1.8s cubic-bezier(0,0,.2,1) infinite; }
.tpl-swatch { width: 16px; height: 20px; border-radius: 4px; border: 2px solid var(--ty-surface-elevated); transition: transform .25s cubic-bezier(.2,.7,.2,1); }
.tpl-swatch + .tpl-swatch { margin-left: -6px; }
.tpl-swatch:nth-child(1) { transform: rotate(-8deg); }
.tpl-swatch:nth-child(3) { transform: rotate(8deg); }
.tpl-chip:hover .tpl-swatch:nth-child(1) { transform: rotate(-14deg) translateX(-2px); }
.tpl-chip:hover .tpl-swatch:nth-child(3) { transform: rotate(14deg) translateX(2px); }
@keyframes tpl-glow {
  0%, 100% { box-shadow: 0 0 0 0 transparent; }
  50% { box-shadow: 0 0 0 5px color-mix(in oklch, var(--brand) 10%, transparent), 0 4px 18px -6px var(--glow); }
}
@keyframes tpl-ping { 75%, 100% { transform: scale(2.4); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .tpl-chip, .tpl-dot::after { animation: none; } }
.starter-box { position: relative; overflow: hidden; aspect-ratio: 16 / 10; background: var(--ty-surface-canvas); }
.starter-box iframe { position: absolute; top: 0; left: 0; border: 0; transform-origin: 0 0; opacity: 0; transition: opacity .6s; }
.starter-box iframe.is-ready { opacity: 1; }
.starter-box:not([data-live]) iframe { pointer-events: none; }
@media (max-width: 700px) { .starter-box[data-live] { aspect-ratio: 390 / 720; } }
")
    (.append (.-head js/document) el)
    el))

(defn- npm-chip []
  [:button.self-start.inline-flex.items-center.gap-2.rounded-full.ty-elevated.border.ty-border.pl-1.pr-3.py-1.cursor-pointer
   {:on {:click #(go! :tyrell.site.docs/getting-started)}}
   [:span.ty-bg-success.ty-text-success++.rounded-full.px-2.text-xs.font-semibold.font-mono {:class ["py-0.5"]}
    versions/TYRELL_COMPONENTS_VERSION]
   [:span.text-xs.font-medium.ty-text "tyrell-components on npm"]
   [:ty-icon.ty-text- {:name "arrow-right" :size "xs"}]])

(defn- templates-chip []
  templates-chip-css
  ;; Static pages outside the router, so a plain link with the router base.
  [:a.tpl-chip.inline-flex.items-center.gap-3.rounded-full.pl-1.pr-4
   {:class ["py-1.5"]
    :href (router/maybe-add-base (:base @router/*router*) "/templates/index.html")}
   [:span.inline-flex.items-center.gap-2.rounded-full.px-3.text-xs.font-semibold
    {:class ["py-1"] :style {:background "var(--tyrell-brand)" :color "white"}}
    [:span.tpl-dot] "New"]
   ;; A few flavor swatches, fanned like a stack of cards.
   [:span.inline-flex
    (for [flavor ["primary" "warning" "success" "danger" "neutral"]]
      [:span.tpl-swatch {:replicant/key flavor :style {:background (str "var(--ty-solid-" flavor ")")}}])]
   [:span.text-sm.font-semibold.ty-text++.whitespace-nowrap "App starters"]
   [:ty-icon.tpl-arrow {:name "arrow-right" :size "sm" :style {:color "var(--tyrell-brand)"}}]])

(defn- hero []
  [:section {:id "top" :class ["@container" "pt-12" "pb-24"]}
   [:div.flex.flex-wrap.items-center.justify-between.gap-3.mb-10 {:class ["@5xl:flex-nowrap"]}
    (npm-chip)
    (templates-chip)]
   [:div.flex.flex-col.gap-12 {:class ["@5xl:flex-row" "@5xl:items-center"]}
    ;; Stacked (phones), this column dissolves so the cards can sit between the
    ;; copy and the call to action: copy, cards, Get started, numbers.
    [:div.gap-7.flex-1.min-w-0 {:class ["contents" "@5xl:flex" "@5xl:flex-col"]}
     [:div.flex.flex-col.gap-5.order-1
      [:h1.ty-text++.font-bold
       {:style {:font-size "clamp(2.5rem, 5vw, 3.75rem)"
                :line-height "1.05"
                :letter-spacing "-0.035em"}}
       "Interaction primitives for every stack."]
      [:p.text-lg.ty-text-.leading-relaxed.max-w-xl
       "Calendars, selects, date pickers and modals as Web Components. They inherit your design system and run in React, Vue, HTMX, ClojureScript or plain HTML."]]
     ;; Full-width and stacked on a phone, side by side from there up.
     [:div.flex.flex-col.gap-3.order-3 {:class ["@md:flex-row" "@md:items-center"]}
      [:div {:class ["w-full" "@md:w-auto"]}
       [:ty-button {:size "lg"
                    :wide true
                    :style ink-button
                    :on {:click #(go! :tyrell.site.docs/getting-started)}}
        "Get started"
        [:ty-icon {:slot "end" :name "arrow-right"}]]]
      [:div {:class ["w-full" "@md:w-auto"] :style {:min-width "16rem"}} (install-command)]]
     [:div.flex.flex-wrap.gap-x-8.gap-y-4.pt-6.border-t.ty-border.order-4
      (for [[value label] [["0" "dependencies"]
                           ["74 kB" (str "brotli, all " (primitive-count))]
                           ["16,000+" "icons in 4 sets, tree-shaken"]]]
        [:div {:replicant/key label}
         [:p.text-2xl.font-bold.ty-text++ {:style {:letter-spacing "-0.02em"}} value]
         [:p.text-sm.ty-text- label]])]]
    ;; Fixed-width column in the row layout; centered under the copy when stacked.
    [:div.w-full.shrink-0.order-2 {:class ["mx-auto" "@5xl:mx-0"] :style {:max-width "36rem"}}
     (starter-fan)]]])

;; ---------------------------------------------------------------------------
;; Frameworks
;; ---------------------------------------------------------------------------

(def ^:private framework-snippets
  [["react" "React" "javascript"
    "import { TyDatePicker } from 'tyrell-react'

<TyDatePicker
  label=\"Check-in\"
  onChange={(e) => setDate(e.detail.value)}
/>"]
   ["vue" "Vue" "html"
    "<ty-date-picker
  label=\"Check-in\"
  @change=\"date = $event.detail.value\"
/>"]
   ["htmx" "HTMX" "html"
    "<form hx-post=\"/bookings\" hx-trigger=\"change\">
  <ty-date-picker name=\"check-in\" label=\"Check-in\">
  </ty-date-picker>
</form>"]
   ["datastar" "Datastar" "html"
    "<div data-signals=\"{checkIn: ''}\">
  <ty-date-picker label=\"Check-in\"
    data-on:change=\"$checkIn = evt.detail.localValue\">
  </ty-date-picker>
  <p data-text=\"$checkIn\"></p>
</div>"]
   ["replicant" "Replicant" "clojure"
    "[:ty-date-picker
 {:label \"Check-in\"
  :on {:change #(set-date! (.. % -detail -value))}}]"]
   ["html" "HTML" "html"
    "<ty-date-picker label=\"Check-in\"></ty-date-picker>

<script>
  document.querySelector('ty-date-picker')
    .addEventListener('change', (e) => console.log(e.detail.value))
</script>"]])

(defn- frameworks []
  [:section {:class ["@container" "py-24"]}
   [:style common/code-theme-css]
   [:div {:class ["flex" "flex-col" "gap-10" "@4xl:flex-row" "@4xl:items-center"]}
    [:div.flex.flex-col.gap-5 {:class ["@4xl:w-2/5" "shrink-0"]}
     (kicker "FRAMEWORK-OPTIONAL")
     (section-heading "Frameworks change. Primitives don't.")
     [:p.ty-text-.leading-relaxed
      "Every Tyrell primitive is a standard Custom Element. Your framework renders it, the browser runs it. React 19, Vue 4 or whatever comes next, the markup stays the same."]
     [:ul.flex.flex-col.gap-3.pt-2
      (for [text ["Typed React wrappers in tyrell-react"
                  "ClojureScript router, i18n and layout in dev.gersak/tyrell"
                  "Plain change events, read from event.detail.value"]]
        [:li.flex.items-center.gap-3.text-sm.ty-text {:replicant/key text}
         [:ty-icon.ty-text-success {:name "check" :size "sm"}]
         text])]]
    [:div.ty-elevated.rounded-xl.border.ty-border.overflow-hidden.flex-1.min-w-0.w-full
     [:ty-tabs {:width "100%" :height "272px"}
      (for [[id label lang code] framework-snippets]
        [:ty-tab {:replicant/key id :id id :label label}
         (common/code-view code lang)])]
     [:div.flex.items-center.gap-2.px-5.py-3.border-t.ty-border.text-xs.ty-text-
      [:ty-icon {:name "code" :size "xs"}]
      "Every tab renders the same <ty-date-picker> element."]]]])

;; ---------------------------------------------------------------------------
;; Catalog
;; ---------------------------------------------------------------------------

(def ^:private catalog
  [["Inputs" "form-input"
    [["Button" "ty-button" :tyrell.site.docs/button]
     ["Input" "ty-input" :tyrell.site.docs/input-field]
     ["Textarea" "ty-textarea" :tyrell.site.docs/textarea]
     ["Checkbox" "ty-checkbox" :tyrell.site.docs/checkbox]
     ["Switch" "ty-switch" :tyrell.site.docs/switch]
     ["Radio Group" "ty-radio-group" :tyrell.site.docs/radio]
     ["File Upload" "ty-file-upload" :tyrell.site.docs/file-upload]]]
   ["Selection" "list"
    [["Select" "ty-select" :tyrell.site.docs/select]
     ["Tag" "ty-tag" :tyrell.site.docs/tag]]]
   ["Date & time" "calendar"
    [["Date Picker" "ty-date-picker" :tyrell.site.docs/date-picker]
     ["Calendar" "ty-calendar" :tyrell.site.docs/calendar]
     ["Calendar Month" "ty-calendar-month" :tyrell.site.docs/calendar-month]]]
   ["Overlays" "layers"
    [["Modal" "ty-modal" :tyrell.site.docs/modal]
     ["Popup" "ty-popup" :tyrell.site.docs/popup]
     ["Tooltip" "ty-tooltip" :tyrell.site.docs/tooltip]]]
   ["Structure" "layout"
    [["Tabs" "ty-tabs" :tyrell.site.docs/tabs]
     ["Wizard" "ty-wizard" :tyrell.site.docs/wizard]
     ["Sortable" "ty-sortable" :tyrell.site.docs/sortable]
     ["Scroll Container" "ty-scroll-container" :tyrell.site.docs/scroll-container]
     ["Resize Observer" "ty-resize-observer" :tyrell.site.docs/resize-observer]
     ["Copy" "ty-copy" :tyrell.site.docs/copy-field]
     ["Icon" "ty-icon" :tyrell.site.docs/icon]]]])

(defn- primitive-count
  "Distinct elements in the catalog, so every count on the page agrees."
  []
  (count (distinct (map second (mapcat last catalog)))))

(defn- primitives-catalog []
  [:section.py-24 {:class ["@container"]}
   [:div.gap-6.items-end.mb-12 {:class ["@3xl:grid-cols-2"] :style {:display "grid"}}
    [:div.flex.flex-col.gap-4
     (kicker "THE CATALOG")
     (section-heading (str (primitive-count) " primitives. Fixed scope."))]
    [:p.ty-text-.leading-relaxed
     "Tyrell has no grid system and no button variants you'd override anyway. It covers the interactive parts that take weeks to build well."]]
   [:div.grid.gap-x-6.gap-y-10
    {:style {:grid-template-columns "repeat(auto-fit, minmax(150px, 1fr))"}}
    (for [[group icon items] catalog]
      [:div.border-t-2.ty-border++.pt-4 {:replicant/key group}
       [:div.flex.items-center.gap-2.mb-3
        [:ty-icon.ty-text-primary {:name icon :size "sm"}]
        [:h3.font-semibold.ty-text++.flex-1 group]
        [:span.text-xs.font-mono.ty-text-- (str (when (< (count items) 10) "0") (count items))]]
       [:ul
        (for [[label tag route-id] items]
          [:li {:replicant/key label}
           [:button.w-full.text-left.py-2.cursor-pointer.group
            {:on {:click #(go! route-id)}}
            [:span.block.text-sm.font-medium.ty-text++.group-hover:underline label]
            [:span.block.text-xs.font-mono.ty-text-- (str "<" tag ">")]]])]])]])

;; ---------------------------------------------------------------------------
;; Theming
;; ---------------------------------------------------------------------------

(def ^:private hand-font "'Patrick Hand', 'Comic Sans MS', cursive")

(def ^:private brands
  [{:name "Default"
    :dark? false
    :card-radius "12px"
    :vars {}}
   {:name "Warm studio"
    :dark? false
    :card-radius "28px"
    :code-style {:font-family hand-font :font-size "0.875rem" :border-radius "999px" :padding "2px 12px"}
    :vars {:--ty-primary-hue "40"
           :--ty-primary-chroma "0.14"
           :--ty-radius-sm "999px"
           :--ty-radius-base "999px"
           :--ty-radius-md "999px"
           ;; lg rounds floating surfaces (the date picker's calendar popup);
           ;; pill-shaped, a popup turns into a circle.
           :--ty-radius-lg "22px"
           :--ty-radius-full "999px"
           :--ty-font-sans hand-font
           :font-family hand-font}}
   {:name "Night ops"
    :dark? true
    :card-radius "0px"
    :code-style {:border-radius "0px"}
    :vars {:--ty-primary-hue "165"
           :--ty-primary-chroma "0.12"
           :--ty-radius-sm "0px"
           :--ty-radius-base "0px"
           :--ty-radius-md "0px"
           :--ty-radius-lg "0px"
           :--ty-radius-full "0px"
           :--ty-font-sans "var(--ty-font-mono)"
           :font-family "var(--ty-font-mono)"}}])

(defn- brand-card [{:keys [name dark? vars card-radius code-style]}]
  [:div.ty-content.border.ty-border.p-5.flex.flex-col.gap-4
   {:replicant/key name
    :data-ty-theme ""
    :class (when dark? "dark")
    :style (assoc vars :border-radius card-radius)}
   [:div.flex.items-center.justify-between
    [:span.text-sm.font-semibold.ty-text++ name]
    [:span.inline-block.w-3.h-3.rounded-full {:style {:background "var(--ty-color-primary)"}}]]
   [:ty-date-picker {:label "Check-in" :value "2026-09-22" :flavor "primary"}]
   [:div.flex.items-center.gap-3
    [:ty-tag {:flavor "primary"} "5 nights"]
    [:ty-switch {:flavor "primary" :checked ""}]
    [:div.flex-1]
    [:ty-button {:flavor "primary" :size "sm"} "Reserve"]]
   [:code.text-xs.ty-text-.pt-3.border-t.ty-border {:style code-style}
    (if (seq vars)
      (str "--ty-primary-hue: " (get vars :--ty-primary-hue) ";")
      "/* defaults */")]])

(defn- theming []
  [:section.py-24 {:class ["@container"]}
   [:div.flex.flex-col.gap-4.max-w-2xl.mb-10
    (kicker "BRING YOUR OWN DESIGN SYSTEM")
    (section-heading "Your look. Tyrell's interaction logic.")
    [:p.ty-text-.leading-relaxed
     "Tyrell handles focus, keyboard navigation, positioning and ARIA. Color, type and spacing come from CSS variables you already own. These three cards run the same components with different variables."]
    [:ty-button.self-start.mt-2 {:size "lg" :appearance "outlined"
                                 :on {:click #(go! :tyrell.site.docs/theming)}}
     "Make it yours"
     [:ty-icon {:slot "end" :name "arrow-right"}]]]
   [:div
    [:div {:class ["gap-5" "@3xl:grid-cols-3"] :style {:display "grid"}}
     (map brand-card brands)]
    [:div {:class ["gap-8" "mt-12" "@3xl:grid-cols-3"] :style {:display "grid"}}
     (for [[icon title text] [["accessibility" "Accessible by default"
                               "ARIA roles, focus management and full keyboard support in every primitive."]
                              ["smartphone" "Mobile-ready"
                               "Popups, calendars and selects adapt to touch and small screens."]
                              ["palette" "16,000+ icons, tree-shaken"
                               "Lucide, Heroicons, Material Design and FontAwesome. Only the icons you use are bundled."]]]
       [:div.flex.gap-4 {:replicant/key title}
        [:div.ty-bg-primary-.rounded-lg.w-10.h-10.flex-shrink-0.flex.items-center.justify-center
         [:ty-icon.ty-text-primary {:name icon :size "md"}]]
        [:div
         [:h3.font-semibold.ty-text++.mb-1 title]
         [:p.text-sm.ty-text-.leading-relaxed text]]])]]])

;; ---------------------------------------------------------------------------
;; App starters
;; ---------------------------------------------------------------------------

(defn- starter-switcher
  "Segmented control: which starter the stage shows."
  [all active]
  ;; Eight names don't fit a phone: one row that scrolls sideways.
  [:ty-scroll-container.rounded-2xl.border.ty-border.min-w-0
   {:overflow-x true :hide-scrollbar true
    :style {:display "block" :max-width "100%" :background "var(--ty-surface-elevated)"}}
   [:div.flex.items-center.gap-1.p-1 {:role "tablist" :style {:width "max-content"}}
   (for [{:keys [id name] :as starter} all
         :let [active? (= starter active)]]
     [:button.rounded-xl.px-3.py-2.text-sm.font-semibold.whitespace-nowrap.cursor-pointer.transition-colors
      {:replicant/key id
       :role "tab"
       :aria-selected (str active?)
       :class (when-not active? ["ty-text-" "hover:ty-text++"])
       :style (when active?
                {:background "var(--ty-text-strong)"
                 :color "var(--ty-surface-canvas)"
                 :box-shadow "0 6px 16px -6px rgb(0 0 0 / 0.35)"})
       ;; Like a tab strip: the picked name slides fully into view.
       :on {:click (fn [^js e]
                     (.scrollIntoView (.-currentTarget e) #js {:inline "center" :block "nearest" :behavior "smooth"})
                     (swap! state/state assoc :landing-starter id))}}
      name])]])

(defn- starter-link [icon label href]
  [:a.inline-flex.items-center.rounded-full.border.ty-border.px-3.text-xs.font-medium.ty-text.hover:ty-text-primary
   {:class ["gap-1.5" "py-1.5"] :href href :target "_blank" :rel "noopener noreferrer"}
   [:ty-icon {:name icon :size "xs"}]
   label])

(defn- starters-stage
  "One starter at a time, running in the page."
  []
  (let [all (starters)
        active (or (some #(when (= (:id %) (:landing-starter @state/state)) %) all)
                   (first all))]
    [:section.py-24.scroll-mt-6.flex.flex-col.gap-10 {:id "starters" :class ["@container"]}
     [:div.flex.flex-col.gap-6 {:class ["@4xl:flex-row" "@4xl:items-end" "@4xl:justify-between"]}
      [:div.flex.flex-col.gap-4
       (kicker "TEMPLATES")
       (section-heading "Templates for you and your agent.")]
      [:p.ty-text-.leading-relaxed {:style {:max-width "26rem"}}
       "Each one is a single HTML file that shows the components used properly: which one where, with its own colors and type. Hand one to your AI agent as the reference before it builds. Try them below."]]
     (when active
       [:div.flex.flex-col.gap-4
        [:div.flex.flex-wrap.items-center.justify-between.gap-3
         (starter-switcher all active)
         [:div.flex.flex-wrap.items-center.gap-2
          (starter-link "maximize" "Full size" (templates-url (str "view.html?t=" (:id active))))
          (starter-link "code" "Source" (str "https://github.com/gersak/tyrell/blob/master/packages/cljs/public/templates/" (:path active)))
          (starter-link "grid" "All starters" (templates-url "index.html"))]]
        [:p.text-sm.ty-text-.leading-relaxed.px-1 (:description active)]
        [:div.rounded-2xl.border.ty-border.overflow-hidden
         {:style {:box-shadow "0 24px 56px -20px rgb(0 0 0 / 0.25)"}}
         (starter-frame active true)]])]))


;; ---------------------------------------------------------------------------
;; Closing
;; ---------------------------------------------------------------------------

(defn- closing []
  [:section.pb-20 {:class ["@container"]}
   [:div.dark.ty-canvas.ty-text.rounded-2xl.px-6.py-12.border.ty-border
    {:data-ty-theme ""
     :style common/brand-inherit
     :class ["@3xl:px-12" "flex" "flex-col" "gap-8" "@3xl:flex-row" "@3xl:items-center" "@3xl:justify-between"]}
    [:div.flex.flex-col.gap-3.max-w-xl
     (section-heading "One package. Every stack.")
     [:p.ty-text-.leading-relaxed
      "Script tags for any server-rendered page, npm for JavaScript frameworks, Clojars for ClojureScript. MIT licensed."]
     [:div.flex.flex-wrap.gap-3.pt-3
      [:ty-button {:style ink-button :on {:click #(go! :tyrell.site.docs/getting-started)}}
       "Get started" [:ty-icon {:slot "end" :name "arrow-right"}]]
      [:a {:href "https://github.com/gersak/tyrell"}
       [:ty-button {:appearance "outlined"
                    :style {:--ty-button-color "var(--ty-text-strong)"
                            :--ty-button-border "var(--ty-border-strong)"}}
        [:ty-icon {:slot "start" :name "github"}]
        "Star on GitHub"]]]]
    [:div.flex.flex-col.gap-3.w-full {:style {:max-width "30rem"}}
     (for [[icon label value] install-routes]
       [:div.flex.flex-col {:replicant/key label :class ["gap-1.5"]}
        [:span.flex.items-center.gap-2.text-xs.font-medium.ty-text--
         [:ty-icon {:name icon :size "xs"}] label]
        [:ty-copy {:value value :format "code"}]])]]
   [:div {:class ["grid" "gap-8" "mt-12" "@3xl:grid-cols-3"]}
    (for [[icon title text href] [["bug" "Report issues"
                                   "Found a bug? Every report helps improve the components."
                                   "https://github.com/gersak/tyrell/issues"]
                                  ["message-square" "Discussions"
                                   "Share ideas, ask questions, show what you've built."
                                   "https://github.com/gersak/tyrell/discussions"]
                                  ["git-branch" "Contribute"
                                   "Docs, components and examples. PRs welcome."
                                   "https://github.com/gersak/tyrell"]]]
      [:a.group.block {:replicant/key title :href href}
       [:div.flex.items-center.gap-2.mb-2
        [:ty-icon.ty-text++ {:name icon :size "sm"}]
        [:h3.font-semibold.ty-text++.group-hover:underline title]
        [:ty-icon.ty-text-- {:name "external-link" :size "xs"}]]
       [:p.text-sm.ty-text-.leading-relaxed text]])]])

(defn- footer []
  [:footer.flex.flex-wrap.items-center.justify-between.gap-4.py-7
   [:div.flex.items-center.gap-3
    [:ty-icon.ty-text-primary {:name "ty-logo" :style {:height 20 :width 60}}]
    [:span.text-sm.ty-text- "MIT licensed · by Robert Geršak"]]
   [:nav.flex.items-center.gap-7
    (for [[label href] [["npm" "https://www.npmjs.com/package/tyrell-components"]
                        ["Clojars" "https://clojars.org/dev.gersak/tyrell"]
                        ["GitHub" "https://github.com/gersak/tyrell"]]]
      [:a.text-sm.font-medium.ty-text-.hover:ty-text-primary
       {:replicant/key label :href href :target "_blank" :rel "noopener noreferrer"}
       label])]])

(defn view []
  [:div
   (band {} (hero))
   (band {:class ["dark" "ty-canvas" "ty-text"] :data-ty-theme "" :style common/brand-inherit} (frameworks))
   (band {} (starters-stage))
   (band {:class ["ty-content" "border-y" "ty-border"]} (theming))
   (band {} (primitives-catalog))
   (band {} (closing))
   (band {:class ["border-t" "ty-border"]} (footer))])

