# Deployment, Security & Backup/Recovery Guide

## 1. Production Deployment Steps (Institutional LAN or Cloud VM)

1. Provision Node.js >= 20 LTS and reverse proxy (Nginx / IIS / Caddy) terminating HTTPS.
2. Copy repository and configure `.env` from `.env.example`:
   - Set `NODE_ENV=production`
   - Generate 64-char hex `JWT_SECRET` and 64-char hex `ENCRYPTION_KEY`
   - Set `APP_URL=https://erp.nikaweriyacoop.lk` (used inside QR verification URLs)
   - Configure `SMS_PROVIDER_MODE=live-http` when connecting an external HTTP SMS gateway via the UI.
3. Install & build:
   ```bash
   npm ci
   npx prisma generate
   npx prisma migrate deploy
   npm run build
   ```
4. Seed initial roles/permissions/admin account (first deploy only):
   ```bash
   npm run db:seed
   ```
   Immediately sign in as `OFF-NKW-001` and change the password.
5. Run as a managed service (PM2 / systemd / Windows Service):
   ```bash
   npm start
   ```

## 2. Database Backup & Recovery Strategy

- **Online Backup via ERP UI:** Super Administrators can download an immediate SQLite snapshot via `System & Backup -> Download Database Backup` (`GET /api/system/backup`).
- **Automated Scheduled Backups (Recommended):**
  - Run `sqlite3 prisma/dev.db ".backup 'backups/coop-$(date +%F).db'"` nightly via Task Scheduler / cron, retaining 30 daily + 12 monthly encrypted off-site copies.
- **PostgreSQL Migration Path:**
  - For multi-node high concurrency, change `provider = "postgresql"` in `prisma/schema.prisma`, set `DATABASE_URL` to PostgreSQL, generate migrations, and use `pg_dump` / WAL archiving.
- **Recovery Drill:**
  1. Stop the Node process (`pm2 stop nikaweriya-erp`).
  2. Restore `prisma/dev.db` from the verified backup snapshot.
  3. Restart the service and run `GET /api/audit/verify-chain` to verify audit log continuity.
