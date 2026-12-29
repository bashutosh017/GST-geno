# AGENTS.md — GST-geno

Local-first GST invoicing mobile app built with **Expo React Native**, **TypeScript**, and **SQLite**, supporting business profiles, customers, product catalogs, GST calculation, invoice history, PDF export, and UPI/QR payment info.

## Architecture & File Layout
Keep changes strictly aligned with the existing layered flow (`screens` → `services` → `database`):

- **App Access**
  - `src/components/AppLock.tsx` — App lock / entry gate
- **Screens (`src/screens/`)**
  - `BusinessProfileScreen.tsx` — Manage business profile & settings
  - `CustomerScreen.tsx` — Manage customer records
  - `ProductScreen.tsx` — Manage product catalog
  - `InvoiceScreen.tsx` — Create invoices (loads customers, products, business settings; calls GST utils & invoice service)
  - `InvoiceHistoryScreen.tsx` — List, issue, and export invoices
- **Services (`src/services/`)**
  - `business.service.ts` — Business profile/settings persistence
  - `customer.service.ts` — Customer CRUD
  - `product.service.ts` — Product CRUD
  - `invoice.service.ts` — Invoice lifecycle (create, load, issue)
  - `pdf.service.ts` — Invoice PDF & UPI/QR export
- **Database (`src/database/`)**
  - `connection.ts` — SQLite connection & initialization
  - `schema.ts` — Database schema definitions
- **Utilities (`src/utils/`)**
  - `gst.ts` — GST tax calculation logic (single source of truth)

## Core Rules for AI Agents
1. **Local-first & offline-safe:** Do not introduce remote servers, cloud storage, or analytics SDKs. All persistent data must flow through `src/database/connection.ts` and `src/services/*.service.ts`.
2. **Respect layer boundaries:**
   - Screens must not query SQLite directly — always go through the relevant `*.service.ts` module.
   - Do not duplicate GST math inside screens; reuse `src/utils/gst.ts` in both `InvoiceScreen.tsx` and `invoice.service.ts`.
3. **Database safety:** When editing `src/database/schema.ts`, ensure existing local data is not silently wiped or broken (use safe migrations / `CREATE TABLE IF NOT EXISTS` or versioned schema checks).
4. **Type safety:** Keep TypeScript strict; avoid `any` in invoice totals, GST rates, and database row mappings.
5. **Security & privacy:** Never hardcode real UPI IDs, GSTINs, phone numbers, API keys, or `EXPO_TOKEN` in code, tests, or docs. Keep `.gemini/` and local credential files ignored.

## Verification Checklist
Before finishing any task or opening a PR, run the repo's checks (verify exact script names in `package.json`):
- `npx tsc --noEmit` — Ensure zero TypeScript errors.
- `npx expo-doctor` — Verify Expo SDK & dependency compatibility.
- `npm run lint --if-present` — Check linting.
- `npm test --if-present` — Run unit tests (especially after touching `src/utils/gst.ts` or `src/services/invoice.service.ts`).

## Documentation Sync
Whenever adding/renaming screens, changing `schema.ts`, updating GST calculation rules, or modifying build/CI workflows, check `README.md` and update the relevant section so docs stay accurate. Do not invent unverified features.
