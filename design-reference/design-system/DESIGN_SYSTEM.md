---
name: "Nikaweriya Cooperative Society — Digital Administration ERP"
description: "Enterprise cooperative administration design system anchored by Deep Burgundy (#8B1732), Soft Gold (#C7A45A), and crisp neutral surfaces with English, Sinhala, and Tamil Unicode support."
---

## Overview

The Nikaweriya Cooperative Society Members Management & Digital Administration ERP is built for daily, high-trust office operations across desktop workstations, tablets, and mobile devices on a shared local network. The visual direction is **Corporate / Modern**: structured, calm, authoritative, and effortless to scan during long administrative sessions.

The brand identity centers on the official Nikaweriya Cooperative Society emblem—preserving its exact circular crest, golden paddy sheaves, united figures, and trilingual inscription—paired with a disciplined light-mode workspace that avoids full-black themes, excessive gradients, or decorative clutter.

## Colors

The palette pairs Deep Burgundy (`#8B1732`) for primary authority and active navigation states with Soft Gold (`#C7A45A`) for ceremonial highlights, membership card accents, and key badges. Workspaces sit on crisp Light Grey (`#F5F6F8`) and pure White (`#FFFFFF`) elevated cards with Dark Charcoal (`#252525`) typography for high legibility. Semantic status tokens (Success Green, Warning Amber, Error Red) are reserved strictly for operational states such as active memberships, pending recommendations, and LAN/gateway alerts.

```yaml
colors:
  maroon-brand: "#8B1732"
  soft-gold: "#C7A45A"
  soft-gold-tint: "#F9F3E5"
  on-soft-gold-tint: "#5C4300"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  light:
    primary: "#8B1732"
    on-primary: "#FFFFFF"
    primary-container: "#FFECED"
    on-primary-container: "#67001E"
    secondary: "#765A17"
    on-secondary: "#FFFFFF"
    secondary-container: "#FFEFD4"
    on-secondary-container: "#402D00"
    tertiary: "#00513D"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#DCFCE7"
    on-tertiary-container: "#003829"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F5F6F8"
    on-background: "#252525"
    surface: "#F5F6F8"
    surface-dim: "#E4E6EB"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F9FAFB"
    surface-container: "#F0F2F5"
    surface-container-high: "#E6E8EC"
    surface-container-highest: "#DCDFE4"
    on-surface: "#252525"
    surface-variant: "#EBEDF0"
    on-surface-variant: "#52525B"
    outline: "#71717A"
    outline-variant: "#D4D4D8"
    inverse-surface: "#252525"
    inverse-on-surface: "#F5F6F8"
    inverse-primary: "#FFB2B9"
  dark:
    primary: "#FFB2B9"
    on-primary: "#67001E"
    primary-container: "#8B1732"
    on-primary-container: "#FFECED"
    secondary: "#E7C274"
    on-secondary: "#402D00"
    secondary-container: "#5C4300"
    on-secondary-container: "#FFEFD4"
    tertiary: "#90D4BA"
    on-tertiary: "#003829"
    tertiary-container: "#00513D"
    on-tertiary-container: "#BBFFE3"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#1B1C1C"
    on-background: "#E4E2E1"
    surface: "#1B1C1C"
    surface-dim: "#131313"
    surface-bright: "#303030"
    surface-container-lowest: "#131313"
    surface-container-low: "#222324"
    surface-container: "#28292B"
    surface-container-high: "#323336"
    surface-container-highest: "#3D3E42"
    on-surface: "#E4E2E1"
    surface-variant: "#3F2B2D"
    on-surface-variant: "#D4D4D8"
    outline: "#A1A1AA"
    outline-variant: "#3F3F46"
    inverse-surface: "#F5F6F8"
    inverse-on-surface: "#252525"
    inverse-primary: "#8B1732"
```

## Typography

**Archivo** provides crisp, authoritative geometry for headings, KPI figures, and navigation headers. **Lato** serves as the primary UI and body font for long-form tables, member records, and forms. **Source Code Pro** handles member numbers, masked NICs, QR verification tokens, and LAN IP/audit timestamps with `tabular-nums`. All screens also load **Noto Sans Sinhala** and **Noto Sans Tamil** from Google Fonts so trilingual cooperative records render with uniform baseline alignment.

```yaml
typography:
  display-lg:
    fontFamily: "Archivo"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Archivo"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Archivo"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Archivo"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.1px
  title-lg:
    fontFamily: "Archivo"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0px
  title-md:
    fontFamily: "Lato"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Lato"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Lato"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Lato"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Lato"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Lato"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 16px
    letterSpacing: 0.25px
  label-sm:
    fontFamily: "Lato"
    fontSize: 11px
    fontWeight: 700
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop layouts (`1280px`–`1920px`) use a fixed, collapsible `260px` left navigation rail paired with a sticky `64px` top bar and a fluid 12-column content workspace on `#F5F6F8`. Tablet layouts (`768px`–`1024px`) collapse the sidebar into a toggleable drawer and reflow KPI grids to 2 columns. Mobile layouts (`360px`–`430px`) use a compact `56px` top bar, single-column cards, a slide-out module drawer, and a fixed bottom navigation bar for primary workflows (Dashboard, Members, AI Scan, SMS, More).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on clean tonal separation (`#F5F6F8` canvas vs `#FFFFFF` cards) and crisp `1px` `outline-variant` (`#D4D4D8`) hairline borders rather than heavy drop shadows. Subtle ambient shadows are reserved exclusively for floating menus, modals, and sticky mobile docks.

## Shapes

Controls and containers use disciplined, enterprise-ready radii: `6px` (`DEFAULT`) for buttons and form inputs, `8px` (`md`) for data tables and nested panels, `12px` (`lg`) for dashboard cards and modals, and `9999px` (`full`) for status pills and avatars.

```yaml
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 12px
  xl: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp, functional, and understated. Hover and focus state changes settle in `120ms`; drawers and modals enter in `220ms` with ease-out deceleration. No decorative loops or bounce animations are used.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Formal, clear, and supportive—written for cooperative administrative officers in English, Sinhala, and Tamil.
- **Capitalisation:** Title Case for navigation items and page headers; Sentence case for form helpers, descriptions, and empty states.
- **Action Labels:** Explicit verb-object phrases (`Add New Member`, `Confirm Selected Updates`, `Verify QR Code`, `Export CSV Report`).
- **Data Integrity:** Mask NICs in list views (`19881234****`), use `tabular-nums` for member IDs, share counts, and dates (`YYYY-MM-DD`), and never display false success states when LAN/SMS/AI services are offline.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
