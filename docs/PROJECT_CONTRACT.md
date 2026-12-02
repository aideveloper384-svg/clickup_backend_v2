# ClickUp Replica — Project Contract

## 1. Source of Truth & Environment Rules
- **Source of Truth:** Local workspace (`clickup_backend-main`).
- **Environment Protection:** `.env.local` must never be created, overwritten, reset, cleaned, committed, pushed, or modified. `DATABASE_URL` and all credentials/tokens must never be printed or exposed.
- **Reference Repositories (Read-Only UI & Pattern Donors Only):**
  - Backend patterns: https://github.com/M-SuhaibGM/clickup_backend
  - Frontend UI patterns: https://github.com/M-SuhaibGM/clickup_fontend
  - Visual parity target: https://clickup.com (authenticated workspace UX)

## 2. Locked Technology Stack
- **Framework:** Next.js 15 App Router (`next@15.0.3`), React 18 (`react@18.3.1`), TypeScript (`^5`).
- **Styling:** Tailwind CSS 3 (`tailwindcss@^3.4.1`) with CSS custom properties (`app/globals.css`) and `tailwind.config.ts` theme tokens. Do NOT upgrade Tailwind.
- **Backend / Database / Auth:** Hosted Supabase Auth + Hosted Postgres + Row-Level Security (RLS).
- **Migrations:** Raw SQL migrations in `supabase/migrations/` executed via `node scripts/migrate.js` (`npm run db:migrate`, `npm run db:migrate:check`).
- **Build Pipeline:** Memory-safe two-phase build via `node scripts/build.js` (`npm run build`: `compile` then `generate`).
- **Banned Technologies:** Docker (in active runtime workflows), Firebase, Firestore, MySQL, SQLite, Prisma, Express, Passport, custom JWTs, Socket.IO, UploadThing.
- **Rejected Donor Anti-Patterns:** Hardcoded `"0 tasks"`, localStorage-only Notepad/Inbox pretending to be synced, Google-only auth, `"coming soon"` fake controls, unscoped user listing (`SELECT * FROM profiles`), and hiding layout bugs with `overflow-x: hidden`.

## 3. Supabase & RLS Security Contract
- Every table in `public` (`profiles`, `workspaces`, `workspace_members`, `spaces`, `lists`, `tasks`, `subtasks`, `task_assignees`, `invitations`, `_migrations`) MUST have RLS enabled (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`).
- **No `USING (true)` or `WITH CHECK (true)` policies** on private tables.
- **`public.profiles`:** Direct `SELECT` is restricted to `id = auth.uid()`. Co-member profile resolution is permitted ONLY through `public.list_workspace_profiles(p_workspace_id uuid)`, which verifies caller membership.
- **Workspace Content (`workspaces`, `spaces`, `lists`, `tasks`, `subtasks`, `task_assignees`):** Scoped by `public.current_workspace_ids()` and `public.can_write_workspace(workspace_id)` (`ADMIN` and `MEMBER` may write; `GUEST` is `SELECT`-only).
- **Admin Operations (`workspace_members` mutations, `invitations` management, `workspaces` update/delete):** Restricted to `public.is_workspace_admin(workspace_id)` with `prevent_removal_of_last_workspace_admin()` trigger protecting the last `ADMIN`.
- **RPC Hygiene:** All `SECURITY DEFINER` RPCs (`bootstrap_current_user`, `accept_workspace_invitation`, `create_workspace`, `set_active_workspace`, `list_workspace_profiles`, `delete_current_user`) use `SET search_path = ''`, schema-qualified references, `auth.uid()` identity derivation, and `REVOKE ALL ... FROM PUBLIC, anon`.

## 4. Definition of Done (Acceptance Gate)
1. **Type Safety & Unit Tests:** `npm run typecheck` and `npm test -- --runInBand` pass with zero skipped assertions.
2. **Database & RLS:** `npm run db:migrate:check` verifies all migrations; `npm run db:verify` passes all Auth, idempotent bootstrap, CRUD, two-user RLS isolation, anonymous denial, admin/member/last-admin guard, and self-service deletion checks.
3. **Auth & Bootstrap Flows:** Email/Password signup & login, Google OAuth (`/auth/callback`), email confirmation (`/auth/confirm`), logout, session refresh, and `middleware.ts` server-side route protection verified on port `3000`.
4. **ClickUp Application Shell:** Pixel-aligned AppRail, collapsible/resizable Sidebar, Workspace Switcher, Spaces/Lists tree, Topbar, Search trigger, Quick-Create modal, Profile/Theme menu, breadcrumbs, view bar, loading skeletons, empty states, and permission-denied states. Unbuilt hubs route cleanly to honest "Not Yet Implemented" status pages.
5. **Responsive Browser E2E:** Verified in real Chromium across 5 viewports (`1920x1080`, `1440x900`, `1280x800`, `768x1024`, `390x844`) with zero horizontal overflow (`scrollWidth <= innerWidth`), zero clipped forms/controls, and zero console/hydration errors.
6. **Production Build & Smoke Test:** `npm run build` succeeds via two-phase `scripts/build.js` and `npm run start` passes live smoke checks on `http://localhost:3000`.
