# Nikaweriya Cooperative Society ERP

Enterprise Cooperative Members Management & Digital Administration ERP built from the official Google Stitch design system (`#8B1732` Deep Burgundy, `#C7A45A` Soft Gold, `#F5F6F8` light grey surfaces, Archivo/Lato/Source Code Pro + Noto Sans Sinhala & Noto Sans Tamil).

## Architecture Overview

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS (`src/`)
- **Backend:** Express REST API + Zod validation + Helmet + Rate Limiting + Multer file uploads + PDFKit + QRCode + Tesseract.js OCR (`server/`)
- **Database:** Prisma ORM + SQLite (`prisma/schema.prisma`, `prisma/migrations/`) with full foreign keys, unique constraints, indexes, and transactional workflows. (Configurable to PostgreSQL via `DATABASE_URL` and `prisma/schema.prisma` provider.)
- **Design Reference:** `/design-reference/` contains all 13 original Stitch HTML exports, rendered PNG previews (desktop & mobile), official emblem PNG/WebP, design tokens, and component snippets.

## Quick Start (Local Installation)

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   Copy `.env.example` to `.env` and set strong random values for `JWT_SECRET` and `ENCRYPTION_KEY` in production.

3. **Run database migrations & seed initial institutional data**
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   npm run db:seed
   ```

4. **Development mode (API + Vite HMR)**
   ```bash
   npm run dev
   ```
   - Frontend dev server: `http://localhost:5173`
   - Backend API server: `http://localhost:3000`

5. **Production build & start**
   ```bash
   npm run build
   npm start
   ```
   Serves both `/api/*` and the compiled SPA on `http://localhost:3000`.

## Seeded Development Accounts

Change all seeded passwords immediately before production deployment:

| Officer ID | Role | Initial Dev Password |
|---|---|---|
| `OFF-NKW-001` | Super Administrator | `CoopAdmin@2026` |
| `OFF-NKW-014` | Executive Officer | `Kumara@2026` |
| `OFF-NKW-002` | Secretary | `Secretary@2026` |
| `OFF-NKW-019` | Chairman | `Chairman@2026` |
| `OFF-NKW-008` | Membership Officer | `Officer@2026` |
| `OFF-NKW-022` | Read-Only User | `Viewer@2026` |

## Testing

- **API & Database Integration Tests:** `npm run test:api`
- **Playwright E2E & Responsive QA:** `node tests/run-e2e.mjs`
