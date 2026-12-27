# UI/UX Specification — TeleCRM Campaign Intelligence

> **Audience:** UI/UX Engineers, Design Systems Engineers, and Frontend Engineers  
> **Source of Truth:** `frontend/index.html`, `frontend/tailwind.config.js`, `frontend/src/index.css`, `frontend/src/tokens.ts`, and `frontend/src/components/**`  
> **Theme Mode:** Dark-only (`class="dark"` on `<html>`, `color-scheme: dark`, `<meta name="theme-color" content="#070B14" />`)  
> **Tech Stack:** React 19, TypeScript 6, Vite 8, Tailwind CSS 3.4, TanStack React Query 5, Recharts 3.10, Lucide React 1.45, Three.js 0.186 (`clsx` + `tailwind-merge`)

---

## 1. Visual Identity & Design Philosophy

**TeleCRM Campaign Intelligence** uses a **Midnight Navy** enterprise analytics aesthetic built around high-contrast data legibility, restrained ambient lighting, hairline layered borders, and semantic status color-coding.

- **Mood:** Precision operational dashboard — dark, calm, audit-grade, low glare.
- **Density:** High information density with consistent 8px base spacing unit (`TOKENS.spacing.unit = 8`), compact tabular numerals, and balanced responsive grids.
- **Differentiation:**
  - **Campaign Analytics views:** Blue/Indigo accent (`#5B8DEF` / `#7C83FD`).
  - **Organic Leads view:** Emerald/Teal accent (`#34D399` / `#2DD4BF`) on the BrandMark, active nav underline, scope chip, and `NEW` badge.
  - **Authentication views:** Split-screen layout with a 49%-width architectural visual panel on desktop and a centered floating card on mobile/right column.

---

## 2. Color System & Design Tokens

All core tokens are defined in both CSS custom properties (`frontend/src/index.css`) and TypeScript (`frontend/src/tokens.ts`), and mapped into Tailwind via `frontend/tailwind.config.js`.

### 2.1 Surface Hierarchy (Darkest → Highest Elevation)

| Token / CSS Variable | Tailwind Class | Hex | Usage |
| :--- | :--- | :--- | :--- |
| `--bg-page` | `bg-surface-page` | `#070B14` | Root viewport background, ambient hero base |
| `--bg-nav` | `bg-surface-nav` | `#0A0F1C` | Sticky top header (`bg-[var(--bg-nav)]/95 backdrop-blur-md`) |
| `--bg-inset` | `bg-surface-inset` | `#0B101D` | Inputs, segmented control tracks, table footers, expanded audit panels |
| `--bg-card` | `bg-surface-card` | `#0F1523` | Standard cards, modals, sticky table columns |
| `--bg-secondary` | `bg-surface-secondary` | `#131B2E` | Secondary buttons, inactive interactive list rows, hover tint base |
| `--bg-elevated` | `bg-surface-elevated` | `#182238` | Tooltips, dropdown menus, toasts, active preset pill, hover states |

**Special Card Gradient (`.tc-card`):**
```css
background: linear-gradient(180deg, rgba(19, 27, 46, 0.45) 0%, rgba(15, 21, 35, 0.96) 100%);
background-color: var(--bg-card);
```

### 2.2 Borders & Dividers

| CSS Variable | Tailwind Class | Value | Usage |
| :--- | :--- | :--- | :--- |
| `--border-subtle` | `border-surface-borderSubtle` | `rgba(148, 163, 184, 0.08)` | Internal card dividers, table row hairlines, chart gridlines |
| `--border-default` | `border-surface-border` | `rgba(148, 163, 184, 0.14)` | Card outlines, inputs, buttons, header bottom border |
| `--border-strong` | `border-surface-borderStrong` | `rgba(148, 163, 184, 0.24)` | Hover borders, dropdown panels, chart tooltips, avatars |
| `--border-focus` | — | `rgba(91, 141, 239, 0.55)` | Focus rings |

### 2.3 Text Hierarchy (WCAG AA+)

| CSS Variable | Tailwind Class | Hex | Usage |
| :--- | :--- | :--- | :--- |
| `--text-primary` | `text-content-primary` | `#F1F5F9` | Headings, KPI values, active tab labels, primary data |
| `--text-secondary` | `text-content-secondary` | `#9BA7BC` | Body copy, subtitles, form labels, secondary button text |
| `--text-muted` | `text-content-muted` | `#718099` | Metadata, table column headers, placeholders, inactive tabs |
| `--text-disabled` | `text-content-disabled` | `#4B566B` | Zero-count cells, disabled controls |

**Text Selection:**
- Background: `rgba(91, 141, 239, 0.28)`
- Foreground: `#F8FAFC`

### 2.4 Brand & Accent Palette

| Token | Hex / Value | Usage |
| :--- | :--- | :--- |
| `--accent-primary` | `#5B8DEF` | Primary CTAs, active tabs, hero KPI accent, chart highlights |
| `--accent-indigo` | `#7C83FD` | Gradient pairing, Fresh Leads status, ambient hero glow |
| `--accent-hover` | `#4C7EE6` | Hover accent |
| `--accent-subtle` | `rgba(91, 141, 239, 0.10)` | Highlight banners, selected dropdown rows, icon wells |
| `--accent-border` | `rgba(91, 141, 239, 0.30)` | Accent pill/banner borders |
| `brand-50` .. `brand-700` | `#EEF4FF`, `#DAE6FF`, `#7CA3F7`, `#5B8DEF`, `#4C7EE6`, `#3B6AD1` | Tailwind brand ramp |

### 2.5 Semantic Palette

| Semantic | Hex (`color`) | Background (`bg`) | Border (`border`) | Subtle Border |
| :--- | :--- | :--- | :--- | :--- |
| **Positive / Success** | `#34D399` | `rgba(52, 211, 153, 0.10)` | `rgba(52, 211, 153, 0.28)` | `rgba(52, 211, 153, 0.16)` |
| **Info / Neutral** | `#60A5FA` | `rgba(96, 165, 250, 0.10)` | `rgba(96, 165, 250, 0.28)` | `rgba(96, 165, 250, 0.16)` |
| **Warning** | `#F0B44C` | `rgba(240, 180, 76, 0.10)` | `rgba(240, 180, 76, 0.30)` | `rgba(240, 180, 76, 0.16)` |
| **Negative / Danger** | `#F16D6D` | `rgba(241, 109, 109, 0.10)` | `rgba(241, 109, 109, 0.30)` | `rgba(241, 109, 109, 0.16)` |
| **Teal** | `#2DD4BF` | `rgba(45, 212, 191, 0.10)` | `rgba(45, 212, 191, 0.28)` | — |
| **Violet** | `#A78BFA` | `rgba(167, 139, 250, 0.12)` | `rgba(167, 139, 250, 0.32)` | — |
| **Muted** | `#94A3B8` | `rgba(148, 163, 184, 0.08)` | `rgba(148, 163, 184, 0.22)` | `rgba(148, 163, 184, 0.12)` |

### 2.6 Canonical CRM Status Colors (`STATUS_CHART_COLORS`)

Used consistently across KPI cards, Donut Chart, Stacked Area Chart, Funnel bars, and Cohort Matrix heatmaps:

| Canonical Status | Hex | Semantic Category |
| :--- | :--- | :--- |
| `Won` | `#34D399` | `positive` |
| `Presentation Done` | `#2DD4BF` | `positive` |
| `Presentation Scheduled` | `#5B8DEF` | `neutral` |
| `Fresh Leads` / `Fresh` | `#7C83FD` | `neutral` |
| `Call Back Later` | `#60A5FA` | `neutral` |
| `Future Prospect` | `#A78BFA` | `neutral` |
| `Fee Pending` | `#F0B44C` | `warning` |
| `Call Not Picked` | `#D99B52` | `warning` |
| `Lost` | `#F16D6D` | `negative` |
| `Not Interested` | `#E05260` | `negative` |
| `Wrong Number` | `#64748B` | `muted` |

### 2.7 Role Badge Colors

| Role | Background | Border | Text |
| :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` | `rgba(167, 139, 250, 0.12)` (`#A78BFA/12`) | `#A78BFA/35` | `#C4B5FD` |
| `ADMIN` | `var(--accent-subtle)` | `var(--accent-border)` | `#8BB3FA` |
| `ASSIGNEE` | `rgba(45, 212, 191, 0.10)` (`#2DD4BF/10`) | `#2DD4BF/30` | `#5EEAD4` |

---

## 3. Typography

Loaded from Google Fonts in `frontend/index.html`:
- **Sans-Serif (`--font-sans`):** `Inter` (weights `400, 500, 600, 700`) with fallback `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`
- **Monospace (`--font-mono`):** `JetBrains Mono` (weights `400, 500, 600, 700`) with fallback `'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace`
- **OpenType Features (body):** `font-feature-settings: 'cv02' 1, 'cv03' 1, 'cv04' 1, 'cv11' 1;`
- **Font Smoothing:** `-webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;`
- **Tabular Numerals:** `.tabular-nums` (`font-variant-numeric: tabular-nums`) applied to all KPI counts, percentages, dates, badges, and table metrics.

### Type Scale Reference

| Element | Size | Weight | Tracking | Font |
| :--- | :--- | :--- | :--- | :--- |
| Auth Hero Headline | `31px` | `600` | `-0.025em` | `Inter` |
| KPI Hero / Donut Total | `28px` | `600` | `-0.03em` | `JetBrains Mono` |
| Auth Card Title / Rate Value | `22px` | `600` | `-0.02em` | `Inter` / `JetBrains Mono` |
| Page Section Title | `15px` | `600` | `-0.015em` | `Inter` |
| Navbar Brand Title | `14px` | `600` | `-0.015em` | `Inter` |
| Card / Section Header (`h2`/`h3`) | `13.5px` | `600` | `-0.01em` | `Inter` |
| Auth Input / Primary Auth CTA | `13.5px` | `400` / `600` | `0` | `Inter` |
| Primary Nav Tab | `12.5px` | `500` | `0` | `Inter` |
| Body / Description / Table Cell | `12px`–`12.5px` | `400`–`500` | `0` | `Inter` / `JetBrains Mono` |
| KPI Label / Button (sm) | `11.5px` | `500` | `0` | `Inter` |
| Table Header (uppercase) | `10.5px` | `600` | `+0.04em` | `Inter` |
| Standardized Pill Badge | `10.5px` | `500` | `+0.02em` | `Inter` / `JetBrains Mono` |
| Micro Badges (`NEW`, `LATEST`, Role) | `8.5px`–`9px` | `600`–`700` | `0` | `JetBrains Mono` |

---

## 4. Radii, Elevation & Ambient Backgrounds

### Border Radii
- **Cards (`--radius-card`):** `12px`
- **Auth Card Container:** `14px`
- **Auth Decorative Canvas:** `16px`
- **Toasts:** `11px`
- **Controls (`--radius-control`):** `8px` (inputs, buttons, segmented containers, icon boxes)
- **Segmented Active Pill:** `6px`
- **Standardized Badge (`--radius-badge`):** `5px`
- **Micro Badges (`NEW`):** `4px`
- **Avatars / Live Dots:** `9999px` (`rounded-full`)

### Box Shadows
| Variable / Class | Value |
| :--- | :--- |
| `--shadow-card` | `0 1px 0 rgba(255, 255, 255, 0.03) inset, 0 8px 24px -16px rgba(0, 0, 0, 0.65)` |
| `--shadow-elevated` | `0 1px 0 rgba(255, 255, 255, 0.05) inset, 0 18px 40px -16px rgba(0, 0, 0, 0.72)` |
| `--shadow-modal` | `0 1px 0 rgba(255, 255, 255, 0.06) inset, 0 28px 70px -20px rgba(0, 0, 0, 0.85)` |
| `shadow-glowBlue` | `0 0 0 1px rgba(91, 141, 239, 0.25), 0 8px 28px -8px rgba(91, 141, 239, 0.25)` |

### Ambient Surfaces
- **`.tc-grid-bg`:** `40px × 40px` subtle grid lines (`rgba(148, 163, 184, 0.045)`).
- **`.tc-ambient-hero`:** Two radial glows at top-left (`rgba(91, 141, 239, 0.14)`) and top-right (`rgba(124, 131, 253, 0.10)`).

---

## 5. Layout Architecture & Navigation

- **Max Content Width:** `1440px` centered (`mx-auto px-4 sm:px-6`).
- **Sticky Header (`Navbar.tsx`):** Two-tier structure with `sticky top-0 z-40` and `backdrop-blur-md`:
  - **Tier 1 (Controls Bar):**
    - Left: `BrandMark` (`32×32px`), title (`TeleCRM Intelligence` or `Organic Leads Intelligence`), `LIVE TELECRM` / `DEMO` pill, sync timestamp (`JetBrains Mono`), vertical divider, and `CampaignSelector` dropdown (or `Organic Lead = YES` scope chip).
    - Right: Segmented Date Presets (`Sep 2–6`, `7D`, `14D`, `All`), Sync Status Pill (`IDLE` / `SYNCING` / `COMPLETE` / `PARTIAL` / `FAILED`), `Refresh` button, primary `Sync TeleCRM` / `Sync Organic` button (for `canManageCrm`), optional `Seed Demo` button (non-production demo mode only), and User Identity block (initials avatar, name, role badge, Change Password icon button, Sign Out button).
  - **Tier 2 (Horizontal Tab Bar):**
    - Scrollable horizontally with hidden scrollbar (`.no-scrollbar`).
    - Tabs: `Overview`, `Created-On Cohorts`, `Assignee Performance`, `Status Changes`, `Leads`* (`canManageCrm`), `Lead Summary`* (`canManageCrm`), `Reconciliation`, `Sync Monitor`, `Organic Leads` (with `NEW` green badge), `User Access Management`* (`isSuperAdmin`, with pending count badge).
    - Active tab has a `2px` bottom border (`--accent-primary` for standard tabs, `--success` for `Organic Leads`).

### URL & Deep-Linking Sync
- Paths: `/`, `/assignees`, `/assignees/:id`, `/organic-leads`, `/lead-summary`, `/user-management`
- Query params: `?campaign=<id>` and `?tab=<tab>` (when on `/`).

---

## 6. Core UI Primitives & Components

### 6.1 Buttons & Inputs (`index.css`)
- **Primary Button (`.tc-btn-primary`):** Linear gradient `#6998F5 → #4E80E6`, dark text `#070B14`, inset top highlight, blue drop shadow, `brightness(1.06)` hover, `translateY(0.5px)` active.
- **Secondary Button (`.tc-btn-secondary`):** `--bg-secondary`, `--text-secondary`, `--border-default`; elevates to `--bg-elevated` and `--text-primary` on hover.
- **Input (`.tc-input`):** `--bg-inset`, `--border-default`, focus ring `0 0 0 3px rgba(91, 141, 239, 0.16)` with `--accent-primary` border.

### 6.2 Standardized Pill Badge (`tokens.ts`)
- Classes: `inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] text-[10.5px] font-medium border tracking-[0.02em] leading-tight select-none whitespace-nowrap`
- Inline styles from `getPillStyle(statusOrSemanticType)` apply 10% background, 28–30% border, and 100% foreground color.

### 6.3 Reusable Primitives (`ui/Primitives.tsx`)
- `SurfaceCard`: `.tc-card overflow-hidden`
- `SectionHeader`: Standard header with eyebrow, icon, title, description, and right-aligned actions.
- `Skeleton`: `animate-pulse rounded-[6px] bg-slate-400/10`
- `EmptyState` / `ErrorState`: Centered icon well (`40×40px`), title, description, optional CTA.
- `CopyButton`: `24×24px` ghost button with 1.6s checkmark confirmation.

### 6.4 BrandMark (`ui/BrandMark.tsx`)
- Custom SVG monogram (`TC` + signal dot) in sizes `sm` (`28px`), `md` (`32px`), `lg` (`40px`).
- Variants: `default` (Blue/Indigo + green dot) and `organic` (Emerald/Teal + `#A7F3D0` dot).

---

## 7. Page & Widget Specifications

### 7.1 KPI Cards (`KpiCards.tsx`)
- **Top Grid:** 12 canonical status cards in `grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2.5`.
  - Card 1 (`Unique Leads`) is the **Hero card** with a `2px` top gradient hairline (`#5B8DEF → #7C83FD → #34D399`), blue-tinted gradient fill, and `LIVE`/`DEMO` pills.
  - All 11 status cards are interactive buttons (`min-h-[104px]`) displaying a `28×28px` tinted icon box, `28px` monospace count, share percentage, and `3px` proportional bar.
- **Bottom Grid:** 4 analytics rate cards (`xl:grid-cols-4`): Presentation Completion Rate (`#34D399`), Contactability Rate (`#5B8DEF`), Fee Pending Rate (`#F0B44C`), Overall Conversion Rate (`#2DD4BF`), each with a `22px` value and `6px` gradient progress gauge.

### 7.2 Campaign Selector (`CampaignSelector.tsx`)
- Popover dropdown (`340px` / `sm:440px` wide) with sticky search input, max-height `290px` scrollable list, Facebook `f` badge (`#1877F2/15`), lead count pills, `NEW` badge, Escape/outside-click close, and keyboard focus management.

### 7.3 Reconciliation Panel (`ReconciliationPanel.tsx`)
- Collapsible audit card with a `3px` left status stripe (`--success` / `--warning` / `--danger`).
- Collapsed bar shows audit status pill, DB Live vs TeleCRM counts, optional Variance badge, Refresh, Export, and Details toggle.
- Expanded state (`--bg-inset`) renders a status-by-status comparison table and two-column raw vs canonical count breakdown.

### 7.4 Created-On Cohort Matrix (`CreatedOnCohortTable.tsx`)
- Horizontally scrollable data matrix with sticky left column (`Current Status`, `200px`), sticky right columns (`Total` `100px`, `% Total` `78px`), sticky `thead` & `tfoot` (`#121A2C`).
- Latest date column highlighted with `#5B8DEF/12` header tint and `LATEST` micro-label.
- Non-zero cells render a tinted heatmap badge whose alpha scales dynamically from `0.08` to `0.32` relative to the matrix maximum.

### 7.5 Data Visualizations (Recharts)
- **Live Status Distribution (`CurrentStatusDonut.tsx`):** Donut chart (`innerRadius=62`, `outerRadius=92`, `paddingAngle=2.2`, `cornerRadius=3`, stroke `#0F1523` `2px`) with centered total and two-column interactive progress legend. Includes dedicated loading skeleton, API error, syncing, sync-failed, and empty states.
- **Status Progression (`StatusTrendChart.tsx`):** `340px`-tall stacked `AreaChart` with vertical linear gradients (`0.55 → 0.05` opacity), dashed gridlines (`3 4`), `JetBrains Mono` axis ticks, and sorted custom hover tooltip.
- **Executive Funnel (`ExecutiveFunnel.tsx`):** Split 12-column layout (`xl:col-span-7` Core Linear Funnel with numbered step badges, progress bars, and drop-off readouts; `xl:col-span-5` Lateral Dispositions list).

### 7.6 Authentication Screens (`components/auth/*`)
- Split-screen (`lg:flex-row`): Left `49%` `AuthVisualPanel` (`#080C17` background, ambient radial glows, grid overlay, floating abstract analytics mockup with `.tc-float-slow`, RBAC copy, and 3 security highlight cards); Right centered `420px` card (`--shadow-modal`) with inline validation, password visibility toggle, and accessible `aria-invalid`/`aria-describedby` bindings.

### 7.7 Notifications (`Toast.tsx`)
- Fixed bottom-right (`bottom-5 right-5 z-[80]`), `max-w-sm`, `3px` left semantic stripe, auto-dismiss (`4000ms` success/info, `7000ms` error), `aria-live="polite"`, `role="alert"` for errors.

---

## 8. Motion, Scrollbars & Accessibility

### Custom Keyframes (`index.css`)
- `.tc-fade-in`: `180ms cubic-bezier(0.16, 1, 0.3, 1)`
- `.tc-slide-up`: `260ms cubic-bezier(0.16, 1, 0.3, 1)` (`translateY(8px → 0)`)
- `.tc-slide-right`: `240ms cubic-bezier(0.16, 1, 0.3, 1)` (`translateX(28px → 0)`)
- `.tc-scale-in`: `160ms cubic-bezier(0.16, 1, 0.3, 1)` (`scale(0.97) → 1`)
- `.tc-float-slow`: `8s ease-in-out infinite` (auth decorative panel)
- `.tc-live-dot`: `2.4s ease-in-out infinite` (opacity `1 → 0.5`)

### Scrollbars & Dark Form Controls
- WebKit scrollbars: `7px × 7px`, transparent track, pill thumb `rgba(148, 163, 184, 0.18)` (`0.34` on hover).
- Native `<input type="date">` calendar icon tinted for dark mode (`filter: invert(0.75) sepia(0.12) hue-rotate(180deg)`).

### Accessibility Checklist
- `:focus-visible` uses a clear `2px solid rgba(91, 141, 239, 0.7)` ring with `2px` offset.
- Global `@media (prefers-reduced-motion: reduce)` collapses all animations and transitions to `0.01ms`.
- Semantic landmarks & ARIA attributes: `aria-current="page"`, `aria-haspopup="listbox"`, `aria-expanded`, `role="alert"`, `role="status"`, `aria-live="polite"`, `aria-invalid`, `aria-describedby`.

---

## 9. Complete Feature & View Inventory

| Area | Key Components |
| :--- | :--- |
| **Campaign Overview** | `KpiCards`, `ReconciliationPanel`, `CurrentStatusDonut`, `CreatedOnCohortTable`, `StatusTrendChart`, `StatusTransitionChart`, `ExecutiveFunnel`, `CohortAnalysisTable`, `DataIntegrityPanel` |
| **Assignee Performance** | `AssigneePerformancePage`, `AssigneeCards`, `AssigneeSummaryTable`, `AssigneeStatusChart`, `AssigneeStatusMatrix`, `AssigneeCohortChart`, `AssigneeTransitionChart`, `AssigneeComparisonView`, `AssigneeDetailDrawer`, `AssigneeReconciliationBanner` |
| **Organic Leads** | `OrganicLeadsPage`, `OrganicKpiCards`, `OrganicStatusVisuals`, `OrganicCohortMatrixTable`, `OrganicCohortTrendChart`, `OrganicReconciliationPanel`, `OrganicLeadDrilldownModal`, `OrganicLeadDetailDrawer` |
| **Lead Summary & Lifecycle** | `LeadSummaryPage`, `LeadSummaryFilters`, `LeadSummaryKpiCards`, `LeadSummaryTable`, `LeadSummaryAssigneePanel`, `LeadSummarySyncCoveragePanel`, `LeadLifecycleTimelinePanel` |
| **Drilldown & Outreach** | `LeadDrilldownModal`, `LeadDetailDrawer`, `SendEmailModal`, `SendWhatsAppModal`, `ExportButton` |
| **Auth & Admin** | `LoginPage`, `RegisterPage`, `PendingApprovalPage`, `ForcePasswordChangePage`, `AuthVisualPanel`, `UserAccessManagementPage` |
