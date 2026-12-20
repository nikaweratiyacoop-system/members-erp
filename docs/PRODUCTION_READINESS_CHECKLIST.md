# Known Limitations & Production Readiness Checklist

## Known Limitations

1. **Private Stitch Image URLs (`lh3.googleusercontent.com/aida/...`):** The 8 sample portrait/scan URLs inside the exported Stitch HTML files require an authenticated Google session and could not be downloaded anonymously. Real uploaded member/officer photos and deterministic initials avatars are used in the production app instead.
2. **Offline Sinhala/Tamil OCR Traineddata:** `tesseract.js` downloads `.traineddata` language packs (`sin`, `tam`, `eng`) at runtime if not pre-cached locally. When running on an air-gapped LAN without internet access, pre-cache `eng.traineddata.gz`, `sin.traineddata.gz`, and `tam.traineddata.gz` locally or configure `OCR_LANG_PATH`, otherwise `tesseract.js` falls back cleanly and flags uncertain/missing fields for mandatory human review.
3. **SMS Gateway Mode:** Out-of-the-box `.env` uses `SMS_PROVIDER_MODE=local-relay` (validating Sri Lankan MSISDN format and recording delivery logs locally). Set `SMS_PROVIDER_MODE=live-http` and enter your provider API key in `SMS Gateway -> Gateway Configuration` to send live carrier SMS.
4. **SQLite Single-Writer Concurrency:** SQLite (`prisma/dev.db`) is ideal for single-server branch/LAN deployments. For multi-server cloud scaling, switch `prisma/schema.prisma` provider to `postgresql` and run migrations against PostgreSQL.

## Production Readiness Checklist

- [x] Official Nikaweriya Cooperative Society emblem preserved (`/assets/official-emblem.png`)
- [x] Deep Burgundy (`#8B1732`), Soft Gold (`#C7A45A`), light surfaces, and English/Sinhala/Tamil typography implemented
- [x] Real database schema & Prisma migration (`prisma/migrations/20261206151848_init`)
- [x] HTTP-only JWT sessions backed by revocable `Session` table
- [x] Backend RBAC enforcement on all protected API routes
- [x] Duplicate NIC and duplicate membership number constraints enforced at API + DB level
- [x] Human-in-the-loop AI OCR review (never auto-approves applications)
- [x] QR verification excludes confidential NIC, phone, address, and financial data
- [x] SMS API keys encrypted at rest with AES-256-GCM and masked in API responses
- [x] Append-only SHA-256 hash-chained Audit Logs with integrity verification endpoint
- [ ] **Pre-Launch Operator Action:** Rotate `JWT_SECRET` and `ENCRYPTION_KEY` in `.env`, change all seeded passwords, enable HTTPS reverse proxy, and configure automated off-site DB backups.
