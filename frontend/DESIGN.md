# DESIGN.md: Antigravity RAG frontend

The UI follows the **Stripe-inspired** design analysis from
[VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md) (`design-md/stripe`, MIT),
adapted for a product dashboard rather than a marketing site. This file documents the system **as implemented**;
the tokens live in `src/index.css`.

## Principles

- **Light-first.** White cards on a cool off-white canvas. Dark mode is the "dark-app shell": deep navy, never black.
- **One accent.** Indigo `#533afd` is for filled primary buttons, links, focus and the active nav item. It is never body text.
- **Thin type.** Inter weight 300 with `ss01` everywhere; display sizes use negative tracking. Don't go above 400 except in tiny UI labels.
- **Tabular numbers.** Every count, latency, token total, size and date gets the `.num` class (`tnum`).
- **Pills for buttons.** All buttons are fully rounded with at least `8px 16px` padding.
- **Gradient mesh only on the hero** (the login page). App screens stay calm: canvas, hairlines and soft shadows.

## Tokens

Use the Tailwind utilities generated from these (for example `bg-canvas`, `text-ink-mute`, `border-hairline`,
`bg-primary`, `text-primary-text`). They switch automatically in dark mode, so **don't write `dark:` variants for colour**.

| Token | Light | Dark | Use |
|---|---|---|---|
| `primary` | `#533afd` | `#533afd` | Filled CTA background |
| `primary-text` | `#533afd` | `#a39dff` | Links, icons, active nav text |
| `primary-tint` | indigo 7% | indigo 16% | Active nav / selected row background |
| `navy` | `#1c1e54` | `#2b2f7a` | User chat bubbles, `.btn-dark` |
| `canvas` | `#ffffff` | `#0f2238` | Cards, panels, sidebar |
| `canvas-soft` | `#f6f9fc` | `#0a1828` | App background, insets |
| `hairline` | `#e3e8ee` | `#1f3651` | 1px borders and dividers |
| `hairline-input` | `#a8c3de` | `#3a5878` | Input borders |
| `ink` | `#0d253d` | `#f6f9fc` | Primary text |
| `ink-secondary` | `#273951` | `#d5deea` | Secondary text, table cells |
| `ink-mute` | `#61718a` | `#93a4bb` | Helper text, captions, axis labels |
| `success` / `warning` / `danger` | text + `-bg` pairs | text + `-bg` pairs | Status pills and alerts only |

All text/background pairs above meet WCAG AA (4.5:1) in both modes.

Radii: `xs 4` · `sm 6` (inputs) · `md 8` (alerts, nav items) · `lg 12` (cards) · `xl 16` (modals) · pill (buttons, tags).
Shadows: `shadow-1` for cards, `shadow-2` for modals and floating panels.

## Type scale

| Class | Size / weight / tracking | Use |
|---|---|---|
| `display-lg` | 32 / 300 / -0.64px | Page titles |
| `display-md` | 26 / 300 / -0.26px | Empty-state titles, auth card title |
| `heading-md` | 20 / 300 / -0.2px | Toolbar titles, modal titles |
| `heading-sm` | 18 / 300 | Card and section titles |
| body (default) | 15 / 300 | Everything else |
| `caption` | 13 / 400 / -0.39px | Labels, KPI tile labels |
| `micro` | 11 / 300 | Metadata, fine print |
| `eyebrow` | 11 / 400 / uppercase | Small section labels |

## Components (`src/index.css`)

- **Buttons:** `.btn-primary` (one per area), `.btn-secondary` (indigo outline), `.btn-ghost`, `.btn-dark`, `.btn-danger-ghost`; add `.btn-lg` for 40px height. `.icon-btn` for 32px round icon buttons.
- **Forms:** `.input` (also for `select` and `textarea`) and `.label`.
- **Containers:** `.card` (+ `.card-pad` for 24px padding), `.modal-backdrop` + `.modal`.
- **Tags:** `.tag-soft` (indigo), `.tag-neutral`, `.tag-success`, `.tag-warning`, `.tag-danger`.
- **Feedback:** `.alert-danger`.
- **Tables:** `.table` (hairline rows, muted 13px headers).

## Responsive behaviour

| Width | Layout |
|---|---|
| < 768px (`md`) | Main sidebar becomes a slide-in drawer behind a top bar with a menu button. Display sizes step down (32 → 26px). |
| < 1024px (`lg`) | Chat's conversation list becomes a drawer (toolbar button); the source panel opens as an overlay. |
| ≥ 1024px | Everything static, side by side. |

Drawers close on backdrop tap, Escape, or choosing an item, and are `invisible` (out of the tab order) while closed.
On touch screens icon buttons and pills grow to at least 40px. Secondary table columns (email, file type) hide below 640px.

## Don'ts

- Don't use raw Tailwind palette colours (`slate-*`, `blue-*`, ...) or hex values in app screens; add a token instead.
- Don't add new accent colours, and don't use indigo as a large surface fill (user bubbles are navy for that reason).
- Don't use rounded-rectangle buttons, or bold (600+) headings.
- The login page is the one exception that uses fixed light hex values: it always renders as the light marketing hero.
