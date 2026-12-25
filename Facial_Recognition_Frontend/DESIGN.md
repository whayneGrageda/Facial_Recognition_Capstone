# FaceTrack design system

FaceTrack now uses one semantic, dual theme design language across the landing page, auth
flow, and all three role workspaces. The reference points are shadcn/ui's token driven
components and ReUI's application shells, stat cards, icon tiles, and data views.

## References studied

- [shadcn/ui theming](https://ui.shadcn.com/docs/theming) for semantic color pairs
  (`background` / `foreground`, `card` / `card-foreground`, `primary` / `primary-foreground`,
  `muted`, `accent`, `destructive`, `border`, `input`, `ring`) and the shared radius scale.
- [shadcn/ui sidebar](https://ui.shadcn.com/docs/components/sidebar) for a collapsible icon
  rail, grouped sidebar content, mobile offcanvas navigation, and a sticky inset workspace.
- [ReUI sidebar and app shell blocks](https://reui.io/components/sidebar) and
  [ReUI dashboard blocks](https://reui.io/blocks/application/dashboard) for the compact
  workspace switcher, breadcrumb header, KPI tiles, and data first page hierarchy.
- [ReUI Icon Tile](https://reui.io/docs/components/base/icon-tile) for consistent icon tiles
  in stat cards, feature cards, list rows, and empty states.
- [shadcn Data Table](https://ui.shadcn.com/docs/components/base/data-table) for the shared
  toolbar, table, and footer anatomy used by every list page.

## Typography

| Role | Family | Use |
| --- | --- | --- |
| Display | **Geist** | Hero and section headings, page titles, card titles, stat values, time stamps, logo wordmark |
| Text and UI | **Manrope** | Body copy, navigation, buttons, forms, tables, labels, helper text |

- One display face and one text face only, as requested.
- Headings use tight tracking (`-0.02em` to `-0.045em`) and a maximum weight of 700.
- No italic text.
- Numeric data uses tabular figures in tables and dashboards.

## Color palette

All components consume semantic custom properties from `src/index.css`. Raw hex values are
kept inside the token layer and intentionally dark media such as camera previews.

### Color balance: 60 / 30 / 10

The interface follows a 60 / 30 / 10 distribution so the palette stays calm while actions pop.

| Share | Role | Where it appears |
| --- | --- | --- |
| **60% neutral** | Canvas, cards, table rows, text | `--background`, `--card`, `--secondary`, `--foreground`, `--muted-foreground`, borders |
| **30% indigo / ink** | Brand structure and quiet emphasis | Brand mark, active navigation, links, icon tiles, charts, heatmap, focus rings, dark landing and auth panels |
| **10% orange accent** | Primary actions and urgent emphasis | Page header CTAs (Add user, Add course, Download reports), form submits, landing and auth primary buttons, security alert count and Alert value, chart 4 |

The accent is deliberately kept out of routine row actions. Edit, archive, restore, and delete
stay indigo, amber, or red so a table with many rows never becomes a wall of orange buttons.

### Brand and status

| Token | Light | Dark | Purpose |
| --- | --- | --- | --- |
| `--primary` | `#4f46e5` | `#818cf8` | Structural brand color: active navigation, links, icon tiles, chart 1 |
| `--primary-hover` | `#4338ca` | `#a5b4fc` | Hover state for brand links and active items |
| `--primary-foreground` | `#ffffff` | `#0b1220` | Text and icons on filled indigo surfaces |
| `--primary-soft` | `#eef2ff` | `rgba(129,140,248,.13)` | Soft icon tiles, selected rows, tinted badges |
| `--primary-border` | `#c7d2fe` | `rgba(129,140,248,.30)` | Soft brand outlines |
| `--action` | `#fb923c` | `#fb923c` | Primary action accent: filled CTA buttons, alert count |
| `--action-hover` | `#fdba74` | `#fdba74` | Lighter hover state for primary actions |
| `--action-active` | `#f97316` | `#f97316` | Pressed state for primary actions |
| `--action-foreground` | `#1a0f02` | `#1a0f02` | Text and icons on orange buttons |
| `--action-soft` | `#fff7ed` | `rgba(251,146,60,.14)` | Alert accent tiles, medium-severity badges |
| `--action-border` | `#fed7aa` | `rgba(251,146,60,.32)` | Soft orange outlines |
| `--action-text` | `#c2410c` | `#fdba74` | Orange text on cards and soft surfaces |
| `--success` | `#059669` | `#34d399` | Time In, secure, verified, positive values |
| `--warning` | `#b45309` | `#fbbf24` | Pending, archive, plain warning states |
| `--destructive` | `#dc2626` | `#f87171` | Errors, delete, high severity, spoof alerts |
| `--info` | `#0369a1` | `#38bdf8` | Informational banners, Time Out, secondary chart accents |

### Light surfaces

| Token | Value | Purpose |
| --- | --- | --- |
| `--background` | `#f6f7f9` | App canvas |
| `--card` | `#ffffff` | Cards, sidebar, top bar, modals, inputs |
| `--secondary` / `--muted` | `#f1f5f9` | Quiet fills, secondary badges, hover surfaces |
| `--foreground` | `#0b1220` | Primary text |
| `--muted-foreground` | `#5f6b7d` | Secondary text and helper copy |
| `--border` | `#e2e8f0` | Default lines and card outlines |
| `--border-strong` | `#cbd5e1` | Input and control outlines |
| `--ink` | `#0b1220` | Intentional dark panels on public pages: auth aside, landing tagline, security band, final CTA |
| `--ink-muted` | `#94a3b8` | Secondary text on intentional dark panels |

### Dark surfaces

| Token | Value | Purpose |
| --- | --- | --- |
| `--background` | `#080d18` | App canvas |
| `--card` | `#0f1728` | Cards and primary surfaces |
| `--popover` | `#131c2e` | Menus and floating panels |
| `--secondary` / `--muted` | `#162033` | Quiet fills and hover surfaces |
| `--foreground` | `#f1f5f9` | Primary text |
| `--muted-foreground` | `#94a3b8` | Secondary text |
| `--border` | `#1e293b` | Default lines |
| `--border-strong` | `#334155` | Stronger outlines and inputs |
| `--sidebar` | `#0c1322` | Workspace navigation |
| `--ink` | `#070c16` | Deep inset panels |

### Charts and heatmap

| Token | Light | Dark |
| --- | --- | --- |
| `--chart-1` | `#4f46e5` | `#818cf8` |
| `--chart-2` | `#0ea5e9` | `#38bdf8` |
| `--chart-3` | `#10b981` | `#34d399` |
| `--chart-4` | `#f97316` | `#fb923c` |
| `--chart-5` | `#f43f5e` | `#fb7185` |
| `--heat-0` | `#eef2f7` | `#162033` |
| `--heat-1` | `#c7d2fe` | `#2e3872` |
| `--heat-2` | `#818cf8` | `#4f58c9` |
| `--heat-3` | `#4f46e5` | `#818cf8` |

## Theme switching

- `ThemeProvider` (`src/contexts/ThemeContext.tsx`) owns the `light` and `dark` state.
- The resolved theme is written to `<html data-theme="...">` and persisted in
  `localStorage` under `facetrack-theme`.
- An inline script in `index.html` applies the saved or system theme before first paint.
- `ThemeToggle` appears on the landing navigation, auth pages, static pages, and dashboard
  top bar. It is a 36px icon button with an accessible label.
- Dark tokens are defined once under `[data-theme='dark']`; no page needs a separate dark
  stylesheet.

## Layout and spacing

- Base spacing unit: 4px. Core steps are 4, 8, 12, 16, 24, 32, 40, 48, 64px.
- Sidebar width: 264px expanded, 76px collapsed icon rail.
- Sidebar type scale: 15px brand, 11px group labels, 13px navigation items, 10px metadata in
  the footer card. This keeps the rail compact next to 30px page titles.
- Mobile navigation: offcanvas 280px drawer under 1024px with a blurred backdrop.
- Top bar: 72px sticky header with breadcrumb, date, theme toggle, and account menu.
- All page containers left-align to the same content axis and share the full 1480px maximum
  width and 32px desktop padding. Settings caps at 1180px and notifications at 1088px for
  readability; data tables always stretch the full content width so every list page keeps the
  same column density and row rhythm.
- Page padding: 28px 32px 48px on desktop, 20px 16px 40px on mobile.
- Radii: controls 10px, cards 16px, pills full, icon tiles 12px, panel accents 20–28px.
- Elevation is restrained: 1px borders carry most structure; shadows only lift menus,
  previews, and modals.

## Component patterns

- **Page header**: one shared row on every screen: title and subtitle on the left, actions on
  the right (`page-header`, `page-title-block`, `page-header-actions`). No separate strip for
  status pills or extra toolbars above the table. Icon + label buttons use the same 36px height,
  same horizontal padding, and 16px icons.
- **Buttons**: 40px default, 36px small, 46px large; 10–14px radius; visible focus ring;
  `scale(0.98)` on active. Primary actions use the orange action accent with dark ink text;
  secondary is a white/dark outline; ghost is quiet; destructive is red; destructive-soft is
  used inside selection bars and row menus.
- **Inputs**: 40px tall (36px inside toolbars), 1px strong border, indigo focus border plus 3px
  translucent ring. Labels always visible on forms; toolbar selects carry `aria-label`.
- **Cards**: white/dark `--card` surface, 1px border, 16px radius, 1px shadow. Dashboard and
  analytics cards never switch to a second dark surface in light mode. Dark mode only swaps
  tokens, so every card stays in the same family.
- **Data tables (shadcn / ReUI pattern)**: every list page uses the same anatomy:
  `page-header` → `data-card` → optional `data-tabs` → `data-toolbar` (search left, filters
  beside it, Reset on the right) → optional `data-bulkbar` → `data-table` → `data-footer`
  (record range left, Previous / page / Next right). Tables use sentence-case 12px headers on
  a transparent row, hairline dividers, 13px cells, 48px rows, hover tint, and horizontal
  scroll inside the card. Metadata catalogues reuse the same anatomy, full-width stretch, row
  height, and Lucide `Edit` icon as the people management tables. Row action groups (28px icon
  buttons with a -2px vertical offset) match the 49px data-row rhythm of the attendance logs
  table, whose cells are governed by 24px status badges and 12px cell padding.
- **Table cell roles**: strong cells are foreground semibold, muted cells are muted foreground,
  monospace/tabular cells hold times, IDs, and dates, and statuses use shared soft badges.
- **Badges and status pills**: soft tinted background, matching border, 24px height. Color is
  always paired with text.
- **Empty and loading states**: icon tile or simple pulse placeholder plus one calm line of
  copy. Table loading and empty rows fill the card body at 16rem height.
- **Modals**: blurred scrim, centered card, 16px radius, sticky content inside `Modal`.
- **Icons**: Lucide at 16px in header action buttons and 15–16px in row icon buttons, sitting
  in 32–36px tiles.

## Page direction

### Landing

- Floating pill navigation with a theme toggle, sign in link, and one primary
  "Create account" action.
- Asymmetric hero with an editorial headline ("Every arrival, accounted for."), a real
  product preview built in the DOM, and two floating scan status cards.
- Flat dot grid background, no large color gradients behind content. Only the hero title
  uses a left to right text gradient.
- Sections in order: capability strip, word by word tagline reveal, product bento, how it
  works, security and privacy, FAQ, final CTA, footer.
- All sample data in the product preview is marked "Sample workspace".

### Auth

- Two column split: a permanently dark brand aside with a sample scan card and three proof
  points, plus a theme aware form column.
- Changed from gradient heavy dark forms to white/dark cards with clear labels, one primary
  action, and inline feedback.
- Registration is a five step flow with a progress stepper, visible labels, inline notices,
  and a camera step with framing guides and capture progress.

### Workspace

- Light sidebar in light mode and navy sidebar in dark mode, with grouped navigation, a
  workspace subtitle, user footer card, and a border mounted collapse control.
- Collapsible to a 76px icon rail. `Ctrl+B` or `Cmd+B` toggles it. The state persists.
- Mobile turns the sidebar into an offcanvas drawer with a dimmed backdrop.
- Top bar carries a breadcrumb (`FaceTrack > current page`), date, theme toggle, and account
  menu with settings for students and faculty.
- Admin and moderator home share one component: a page header with live status and Refresh,
  three identical KPI cards (Total active today, Attendance rate, Security status), then a
  two-column bento with the live attendance table on the left and the unresolved alert queue
  on the right. The alert queue uses the same card surface as the table, shows compact alert
  rows (severity icon, title, timestamp, type badge, excerpt, actions), and keeps the camera
  capture inside the "View analysis" dialog rather than bloating the list.
- Severity is carried by tinted icon tiles and badges, not by switching whole panels to black
  or heavy colored backgrounds. No dashboard card uses a separate dark surface in light mode.

## Motion

- Standard easing: `cubic-bezier(0.22, 1, 0.36, 1)`.
- Durations: 180–280ms for state changes, 420–660ms for page and scroll reveals.
- Only `transform`, `opacity`, and color are animated for motion; progress widths are the
  one exception for data meters.
- `prefers-reduced-motion: reduce` removes transforms, tagline reveals, and smooth scroll.
- Landing sections reveal once with `IntersectionObserver`. The tagline lights words one at
  a time as each word crosses its own trigger line.

## Accessibility notes

- Skip to content link on the landing and legal pages.
- Visible focus rings are global and use the indigo brand ring.
- `aria-current="page"` on the active workspace item; `aria-current="step"` on the active
  registration step.
- Theme toggle and icon-only controls carry labels; password fields have show/hide labels.
- Auth forms use connected labels, relevant `autocomplete` values, and `aria-invalid` plus
  inline error text.
- Tables scroll inside cards at narrow widths; the page itself stays within 390px at mobile.
- Contrast targets: primary action buttons reach 8.34:1 in light (`#fb923c` on `#1a0f02`)
  and 8.34:1 in dark (`#fb923c` on `#1a0f02`); hover moves to `#fdba74`; muted body text on
  the canvas reaches 5.04:1 in light and 7.58:1 in dark.
