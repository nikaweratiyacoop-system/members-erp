# Nikaweriya Cooperative Society ERP — Design Reference Inventory

**Source:** Google Stitch Export Archive (`stitch_nikaweriya_cooperative_erp_system.zip`)  
**Export Date:** 2026-12-06  
**Note on Stitch MCP:** The connected Stitch MCP account contained unrelated Zentro projects only; all official Nikaweriya Cooperative ERP designs were exported from the supplied Stitch archive and rendered to high-resolution PNG previews via headless Microsoft Edge (Playwright).

---

## Folder Structure

```text
/design-reference
  /screens          # Original Stitch code.html + full-page PNG preview per screen (13 screens)
  /desktop          # Desktop HTML copies + 1440x900@2x PNG previews (12 desktop screens)
  /mobile           # Mobile HTML copy + 390x844@2x PNG preview (mobile_dashboard)
  /logos            # Official Nikaweriya Cooperative Society emblem (PNG & WebP)
  /icons            # Material Symbols Outlined manifest (47 icons) + extracted inline SVG
  /assets           # Asset manifest documenting auth-gated private lh3.googleusercontent.com URLs
  /components       # Extracted canonical Stitch HTML components (sidebar, header, table, mobile nav, tailwind config)
  /design-system    # DESIGN_SYSTEM.md + tokens.json
  /documentation    # This inventory & screen-to-module mapping
```

---

## Mapping: 17 Established Screens → 13 Stitch Export Modules

| # | Established Screen Name | Stitch Export Folder | Notes |
|---|---|---|---|
| 01 | Login | `login_nikaweriya_cooperative_erp` | Trilingual language selector, LAN/DB status bar, Officer ID + Password + Forgot Password |
| 02 | Executive Dashboard | `executive_dashboard_nikaweriya_cooperative_erp` | 10 KPI cards, Quick Operations, Monthly Registration chart, Top GN Divisions, Recent Registrations, Meetings, Recent AI Scans |
| 03 | Member Management | `member_management_nikaweriya_cooperative_erp` | Search, multi-filter bar, bulk actions, duplicate review, member table with masked NICs, pagination |
| 04 | Mobile Dashboard | `mobile_dashboard_nikaweriya_cooperative_erp` | 390px mobile header, 2x2 quick actions, KPI cards, SMS balance card, recent registrations, fixed 5-tab bottom nav |
| 05 | Add Member Wizard | `add_member_wizard_nikaweriya_cooperative_erp` | 6-step registration wizard (Personal, Contact/GN, Membership/Shares, Family/Successors, Documents/Signature, Summary/Routing) |
| 06 | Member Profile | `member_profile_nikaweriya_cooperative_erp` | 7 profile tabs (Overview, Personal, Membership, Shares, Family/Successors, Documents, Signature) + Approval/Recommendation & Status Controls |
| 07 | AI Extraction Review | `ai_document_extraction_review_nikaweriya_cooperative_erp` | Split document viewer (zoom/rotate) + OCR extracted fields with confidence scores, manual correction, Save Draft / Confirm / Reject |
| 08 | QR Membership Card Preview | `qr_membership_card_preview_nikaweriya_cooperative_erp` | Front (Deep Burgundy + Gold) & Back (QR token + verification URL) card previews, PNG/PDF/Print export, Regenerate QR Token |
| 09 | Officers & Staff Management | `officers_staff_management_nikaweriya_cooperative_erp` | Officers Directory, Add New Officer form, Officer Profile card & responsibilities |
| 10 | Role & Permission Management | `roles_permissions_nikaweriya_cooperative_erp` | Configurable roles list + 8-module × 7-action (View/Create/Edit/Delete/Approve/Export/Manage) RBAC matrix |
| 11 | SMS Gateway Management | `sms_gateway_messaging_nikaweriya_cooperative_erp` | Tab 4: Gateway Configuration (provider, Sender ID, masked API key, Test Connection, Send Test SMS) |
| 12 | Single SMS | `sms_gateway_messaging_nikaweriya_cooperative_erp` | Tab 1 (Mode: Single SMS — Individual Member / Officer) |
| 13 | Bulk SMS | `sms_gateway_messaging_nikaweriya_cooperative_erp` | Tab 1 (Mode: Bulk SMS — By GN Division / Group, Sinhala/Tamil/English Unicode counter) |
| 14 | SMS Templates | `sms_gateway_messaging_nikaweriya_cooperative_erp` | Tab 2: SMS Templates management |
| 15 | SMS Delivery Reports | `sms_gateway_messaging_nikaweriya_cooperative_erp` | Tab 3: Delivery Reports table (Message ID, Recipient, Mobile, Status, Gateway Response) |
| 16 | Notification Centre | `notification_centre_nikaweriya_cooperative_erp` | Unified notifications list, unread badges, Mark All as Read, In-App Notification Preferences |
| 17 | Audit Logs | `audit_logs_security_nikaweriya_cooperative_erp` | Tamper-evident Audit Logs & Security History table, filters, Export Audit CSV |

---

## Design System & Assets Verification

- **Official Emblem:** `logos/official-emblem.png` (verified PNG `89 50 4E 47`, extracted from embedded base64 across all 13 screens) and `logos/logo-compact.webp` / `logos/logo-compact.png`.
- **Icons:** 47 `Material Symbols Outlined` icons catalogued in `icons/material-symbols-manifest.json`, plus QR vector SVG in `icons/qr_membership_card_preview_nikaweriya_cooperative_erp-svg-1.svg`.
- **Remote Assets (`assets/assets-manifest.json`):** 8 sample avatar/document preview URLs in the Stitch HTML pointed to private `lh3.googleusercontent.com/aida/...` links that require an authenticated Google session (`text/html` login redirect when fetched unauthenticated). No fabricated placeholders were saved; the production app stores and serves real uploaded photos/documents locally and renders crisp institutional initials avatars when a photo is absent.
