# Nikaweriya Cooperative Society ERP — API Documentation

Base URL: `/api`  
Machine-readable OpenAPI 3.0 JSON: `GET /api/docs.json`  
Authentication: HTTP-only cookie `nkw_session` (HS256 JWT backed by `Session` table revocation checks) or `Authorization: Bearer <token>`.

---

## Authentication (`/api/auth`)

| Method | Endpoint | Permission | Description |
|---|---|---|---|
| `POST` | `/api/auth/login` | Public (Rate-limited) | Authenticate with Officer ID / email and password; logs Audit record. |
| `POST` | `/api/auth/logout` | Authenticated | Revokes active session in DB and clears cookie. |
| `GET` | `/api/auth/me` | Authenticated | Returns current officer profile, role, and permission codes. |
| `GET` | `/api/auth/sessions` | Authenticated | Lists active sessions for the current user. |
| `DELETE` | `/api/auth/sessions/:id` | Authenticated | Revokes a specific session. |
| `POST` | `/api/auth/request-password-reset` | Public | Logs a password reset token request for administrator verification. |
| `POST` | `/api/auth/change-password` | Authenticated | Changes current user password after verifying old password. |

## Executive Dashboard (`/api/dashboard`)

| Method | Endpoint | Permission | Description |
|---|---|---|---|
| `GET` | `/api/dashboard` | `dashboard:view` | Real-time aggregations: total/active/inactive members, pending approvals/recommendations, officers, share capital, SMS balance, monthly trends, GN breakdown, recent scans, and audit activities. |
| `GET` | `/api/dashboard/search?q=` | Authenticated | Global search across members (masked NIC) and officers. |

## Members & Registration (`/api/members`)

| Method | Endpoint | Permission | Description |
|---|---|---|---|
| `GET` | `/api/members` | `members:view` | Paginated search & filter (`q`, `status`, `gnDivision`, `category`) returning masked NICs. |
| `GET` | `/api/members/next-number` | `members:view` | Generates next unique `NKW-YYYY-XXXX` membership number. |
| `GET` | `/api/members/check-nic?nic=` | `members:view` | Validates Sri Lankan NIC (9V/X or 12 digits) and checks duplicates. |
| `GET` | `/api/members/export/csv` | `members:export` | Exports filtered members to UTF-8 BOM CSV with formula-injection protection. |
| `POST` | `/api/members` | `members:create` | Transactional registration (draft or submitted) creating Member, Application, Workflow, Recommendations, Successors, Share Deposit, History, and Audit Log. |
| `GET` | `/api/members/:id` | `members:view` | Returns full member profile, successors, documents, shares, QR tokens, workflow, and history. |
| `PATCH` | `/api/members/:id` | `members:edit` | Updates member fields with duplicate NIC guard. |
| `POST` | `/api/members/:id/photo` | `members:edit` | Uploads member photograph (JPG/PNG/WEBP <= 10MB). |
| `POST` | `/api/members/:id/documents` | `documents_qr:create` | Uploads supporting documents (JPG/PNG/WEBP/PDF <= 10MB). |
| `POST` | `/api/members/:id/successors` | `members:edit` | Adds a legal successor / nominee. |
| `POST` | `/api/members/:id/shares` | `finance:create` | Records share contribution receipt and atomically increments `totalSharesAmount`. |
| `POST` | `/api/members/:id/workflow/advance` | `registration:approve` | Advances `SUBMIT`, `OFFICER_REVIEW`, `GN_RECOMMENDATION`, `COMMITTEE_RECOMMENDATION`, or `FINAL_APPROVAL`. |
| `PATCH` | `/api/members/:id/status` | `members:approve` | Administrative status transition (`ACTIVE`, `INACTIVE`, `SUSPENDED`) with mandatory audit reason. |

## AI Document OCR Review (`/api/ai-ocr`)

| Method | Endpoint | Permission | Description |
|---|---|---|---|
| `GET` | `/api/ai-ocr` | `registration:view` | Lists OCR extractions awaiting or completed human review. |
| `POST` | `/api/ai-ocr/upload` | `registration:create` | Uploads scanned application and runs `tesseract.js` extraction (`eng+sin+tam`). |
| `POST` | `/api/ai-ocr/:id/reprocess` | `registration:edit` | Re-runs OCR extraction on stored document. |
| `PATCH` | `/api/ai-ocr/:id/review` | `registration:edit` | Saves human corrections (`SAVE_DRAFT`, `CONFIRM`, or `REJECT`). Never auto-approves memberships. |

## QR Membership Cards (`/api/qr`)

| Method | Endpoint | Permission | Description |
|---|---|---|---|
| `GET` | `/api/qr/verify/:token` | Public | Verifies QR token validity and active membership status without exposing NIC, phone, address, or shares. |
| `GET` | `/api/qr/member/:memberId` | `documents_qr:view` | Retrieves or issues active QR token + data URL for active member. |
| `POST` | `/api/qr/member/:memberId/regenerate` | `documents_qr:create` | Revokes prior active tokens and issues a fresh random QR token. |
| `GET` | `/api/qr/member/:memberId/export/png` | `documents_qr:export` | Downloads high-resolution QR PNG. |
| `GET` | `/api/qr/member/:memberId/export/pdf` | `documents_qr:export` | Generates printable Front & Back CR80 membership card PDF with official emblem. |

## Officers, Roles & RBAC (`/api/officers`, `/api/roles`)

| Method | Endpoint | Permission | Description |
|---|---|---|---|
| `GET` | `/api/officers` | `officers:view` | Lists officers, departments, and account statuses. |
| `POST` | `/api/officers` | `officers:create` | Creates officer + linked user account in a single transaction. |
| `PATCH` | `/api/officers/:id` | `officers:edit` | Updates officer profile, role, responsibilities, or activates/deactivates account (revoking sessions on deactivation). |
| `POST` | `/api/officers/:id/reset-password` | `officers:edit` | Resets officer password and revokes existing sessions. |
| `GET` | `/api/roles` | `system:view` | Returns all roles and permission matrix. |
| `POST` | `/api/roles` | `system:manage` | Creates custom role with privilege-escalation prevention. |
| `PUT` | `/api/roles/:id/permissions` | `system:manage` | Updates role permission matrix (protects Super Admin & self-escalation). |

## SMS Gateway, Notifications & Audit (`/api/sms`, `/api/notifications`, `/api/audit`)

- `GET /api/sms/overview`, `PUT /api/sms/gateway` (`system:manage`), `POST /api/sms/gateway/test`, `GET/POST/DELETE /api/sms/templates`, `POST /api/sms/send`, `GET /api/sms/reports`, `POST /api/sms/reports/:recipientId/retry`.
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST /api/notifications/mark-all-read`, `PUT /api/notifications/preferences`.
- `GET /api/audit`, `GET /api/audit/verify-chain`, `GET /api/audit/export/csv` (append-only; no update or delete endpoints).
- `GET /api/system/backup` (`system:manage`) downloads database snapshot.
