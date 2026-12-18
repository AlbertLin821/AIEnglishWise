# Unified Accounts and School Roster Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One account per person for Speaking and Writing, a single login page with a platform switcher, and a school → teacher → class → student roster managed in one place.

**Architecture:** A new account center service (`speaking/apps/accounts`, own Postgres database `accounts`) owns identities, passwords, schools, classes, memberships and platform enablement, and signs RS256 access tokens. Speaking and Writing verify those tokens with the public key and map them to their own existing user rows through a new `identityId` column. The account center pushes full-state copies of identities and classes to each platform through an internal API, with a retrying outbox, so each platform enforces access from local data.

**Tech Stack:** NestJS 12, Prisma 6.19.3, zod 4, `@nestjs/jwt` (RS256), passport-jwt, PostgreSQL 16, React 19 + Vite (speaking web), React (writing `client/`), vitest, Docker Compose (`deploy/local/compose.yaml`).

**Spec:** `docs/superpowers/specs/2026-12-18-unified-accounts-design.md`

## Global Constraints

- Local Docker only. Never touch the production site.
- Staff (ADMIN, TEACHER) log in with email. Students log in with `學校代碼-學號`, e.g. `KS-1301`, unique system-wide.
- Student forgotten passwords: reset by admins and by teachers of the student's class. No email for students.
- Platform enablement is per class; a school sets the default, an admin may override per class; teachers cannot change it.
- A teacher may only be assigned to a class whose enabled platforms are all enabled on the teacher's account; otherwise reject with `TEACHER_PLATFORM_MISSING`.
- A class belongs to exactly one school. A teacher may belong to several schools. Under a school, show only that teacher's classes in that school.
- A student belongs to one school. Only admins move a student between schools; the old account name stays as a login alias.
- Teachers see only their own schools and only classes they lead or co-teach. Admins see everything.
- Closing a platform for a class: no new activities; past attempts and scores remain readable (GET only).
- Activity credits and per-teacher AI credits stay inside each platform, unchanged.
- The left menu item keeps the name 「班級與學生」.
- The homepage (`client/src/pages/PlatformEntry.tsx`) Speaking and Writing entries are unchanged.
- UI copy in zh-TW, en and vi (`speaking/packages/i18n` keys in all three). No em dash (—) in copy.
- Speaking UI uses `@speakingwise/ui` components and tokens only.
- Do not edit Chinese files with PowerShell `Set-Content`.
- Demo password for every local account after reseed: `demo123!`.
- **Commits:** Albert approves every commit (he says 「送出」). Each task ends with a checkpoint listing its files instead of a commit. Codex edits the same tree, so when committing later stage only this plan's files.

## Review Focus

1. **A student in two classes with different platforms** (one class speaking-only, one both): writing must be fully usable because one active class enables it. Test in Task 3 (`platformAccess` union) and Task 6.
2. **Token from before a password change or account disable**: must be rejected on both platforms even though the token signature is valid. Test in Tasks 6 and 7 (`identityAuthVersion` mismatch → 401).
3. **Platform push fails mid-change** (platform down): account center keeps the job, retries, and `POST /sync/resync` restores equality. Test in Task 5.
4. **Teacher in two schools opens the tree**: each school node lists only that school's classes, and co-taught classes appear once per school. Test in Task 4 (`buildTree`).
5. **Importing a roster where a student account already exists** in the same school: update the name and add membership instead of creating a duplicate; existing in another school: reject the row with `STUDENT_IN_OTHER_SCHOOL`. Test in Task 4.

---

## File Structure

```
speaking/apps/accounts/                      account center (new app in the speaking pnpm workspace)
  package.json, tsconfig.json, nest-cli.json
  prisma/schema.prisma                       Identity, School, SchoolTeacher, RosterClass, RosterClassTeacher,
                                             RosterClassStudent, AccountAlias, PlatformLink, RefreshToken,
                                             PasswordRequest, SyncJob
  src/main.ts, src/app.module.ts, src/config/env.ts
  src/prisma/prisma.service.ts
  src/auth/keys.ts                           load RS256 key pair
  src/auth/tokens.ts                         signAccessToken / refresh token helpers
  src/auth/auth.controller.ts, auth.service.ts, jwt.guard.ts, current-actor.decorator.ts
  src/access/rules.ts                        pure access + enablement rules (no DB)
  src/roster/roster.controller.ts, roster.service.ts, tree.ts, import.ts
  src/staff/staff.controller.ts, staff.service.ts
  src/sync/outbox.ts, pusher.ts, sync.controller.ts, platform-client.ts
  src/**/*.test.ts
speaking/apps/api/src/identity/              speaking side of the bridge
  identity-token.ts, internal-roster.controller.ts, internal-key.guard.ts, read-only.guard.ts
speaking/apps/api/prisma/migrations/<ts>_identity_bridge/
server/src/identity/                         writing side of the bridge (same file names)
server/prisma/migrations/<ts>_identity_bridge/
speaking/apps/web/src/features/auth/         single login, platform switcher
speaking/apps/web/src/features/roster/       tree page (班級與學生) and staff accounts tree (平台管理)
client/src/accountsSession.ts                writing client's bridge to the account center
deploy/local/compose.yaml                    accounts-api service, keys, proxy target
scripts/demo/reset-unified-accounts.cjs      local wipe + reseed
```

---

### Task 1: Account center service skeleton and data model

**Files:**
- Create: `speaking/apps/accounts/{package.json,tsconfig.json,nest-cli.json}`, `prisma/schema.prisma`, `src/main.ts`, `src/app.module.ts`, `src/config/env.ts`, `src/prisma/prisma.service.ts`, `src/health.controller.ts`
- Modify: `speaking/pnpm-workspace.yaml` (if apps/* is not already globbed), `deploy/local/compose.yaml`, `client/vite.config.ts`, `.secrets/local-docker-accounts.env` (new, not committed)
- Test: `speaking/apps/accounts/src/config/env.test.ts`

**Interfaces:**
- Produces: service on port `3010`, global prefix `api`, served to browsers at `/accounts/api/*` (writing-web proxy rewrites `/accounts` away, like `/speaking/api`). Env: `DATABASE_URL` (db `accounts`), `ACCOUNTS_JWT_PRIVATE_KEY`, `ACCOUNTS_JWT_PUBLIC_KEY` (PEM, `\n` escaped), `ACCOUNTS_INTERNAL_KEY` (≥32 chars), `SPEAKING_INTERNAL_URL=http://speaking-api:3002/api`, `WRITING_INTERNAL_URL=http://writing-api:3000/api`.
- Prisma models (field names fixed for later tasks):
  - `Identity { id uuid, role IdentityRole(ADMIN|TEACHER|STUDENT), account String @unique (lowercased email for staff, upper-case school-code login for students), name, passwordHash, authVersion Int @default(0), speakingEnabled Boolean @default(false), writingEnabled Boolean @default(false), schoolId uuid? (students only), disabledAt DateTime?, createdAt }` — the two `*Enabled` flags apply to staff only; student access is derived from classes.
  - `School { id uuid, name @unique, code @unique (A–Z0–9, 2–8 chars), speakingDefault Boolean, writingDefault Boolean }`
  - `SchoolTeacher { schoolId, teacherId → Identity, @@id([schoolId, teacherId]) }`
  - `RosterClass { id uuid, schoolId, name, speakingOverride Boolean?, writingOverride Boolean?, createdBy, deletedAt? }` (null override = use school default)
  - `RosterClassTeacher { classId, teacherId, lead Boolean }`, `RosterClassStudent { classId, studentId, removedAt? }`
  - `AccountAlias { account @id, identityId }`
  - `PlatformLink { identityId, platform ('speaking'|'writing'), localId String, @@id([identityId, platform]) }`
  - `RefreshToken { id uuid, identityId, tokenHash @unique, expiresAt, revokedAt? }`
  - `PasswordRequest { id uuid, studentId, createdAt, resolvedAt?, resolvedBy? }`
  - `SyncJob { id bigserial, platform, kind ('identity'|'class'), refId uuid, attempts Int @default(0), lastError String?, nextAttemptAt DateTime, doneAt DateTime?, @@index([doneAt, nextAttemptAt]) }`

- [ ] **Step 1: Write the failing test** `env.test.ts`: `validateEnv` rejects a missing `ACCOUNTS_INTERNAL_KEY`, rejects one shorter than 32 chars, and accepts a full set (assert returned `PORT === 3010` default).
- [ ] **Step 2: Run** `pnpm --filter @speakingwise/accounts test` → FAIL (module missing).
- [ ] **Step 3: Create the app** mirroring `speaking/apps/api` conventions (zod env, `PrismaService`, `GET /api/health` → `{ ok: true }`), the schema above and its first migration. Package name `@speakingwise/accounts`, dependency versions copied from `speaking/apps/api/package.json`.
- [ ] **Step 4: Wire Docker.** Add `accounts-api` to `deploy/local/compose.yaml` using the `*runtime` anchor, `env_file: ../../.secrets/local-docker-accounts.env`, volume `../../speaking/apps/accounts/src`, command `pnpm --filter @speakingwise/accounts exec prisma migrate deploy && pnpm --filter @speakingwise/accounts dev`. Create database `accounts` in the postgres init (or in the command with `createdb` if missing). Add `/accounts/api` → `ACCOUNTS_API_TARGET` proxy (with `rewrite` stripping `/accounts`) in `client/vite.config.ts` and set `ACCOUNTS_API_TARGET=http://accounts-api:3010` on writing-web. Generate an RS256 key pair once into `.secrets/local-docker-accounts.env`; put the public key and `ACCOUNTS_INTERNAL_KEY` into `.secrets/local-docker-speaking.env` and the writing env file too.
- [ ] **Step 5: Run** the env test → PASS; `docker compose -f deploy/local/compose.yaml up -d accounts-api writing-web` then `curl -s http://127.0.0.1:5196/accounts/api/health` → `{"ok":true}`.
- [ ] **Step 6: Checkpoint** — list changed files; no commit.

### Task 2: Login, refresh, logout, me, password change

**Files:**
- Create: `src/auth/{keys.ts,tokens.ts,auth.service.ts,auth.controller.ts,jwt.guard.ts,current-actor.decorator.ts}`
- Test: `src/auth/auth.service.test.ts`, `src/auth/tokens.test.ts`

**Interfaces:**
- Consumes: Task 1 models; `platformAccess` from Task 3 (implement Task 3 first if executing out of order; the claim needs it).
- Produces:
  - `signAccessToken(identity, platforms: Platform[]): Promise<string>` — RS256, 15 min, claims `{ sub: identity.id, role, av: authVersion, platforms, name }`, `iss: 'aienglishwise-accounts'`, `aud: 'aienglishwise'`.
  - `type Platform = 'speaking' | 'writing'`; `type AccessClaims = { sub: string; role: 'ADMIN'|'TEACHER'|'STUDENT'; av: number; platforms: Platform[]; name: string }` exported from `src/auth/tokens.ts` and duplicated verbatim in each platform's `identity-token.ts`.
  - `POST /auth/login { account, password }` → `{ accessToken, identity: { id, role, name, account, platforms } }` and sets httpOnly cookie `aew_refresh` (path `/accounts/api/auth`, SameSite Lax, 30 days, rotated on use, stored hashed in `RefreshToken`).
  - `POST /auth/refresh` (cookie) → same body or 401; `POST /auth/logout` revokes; `GET /me` (bearer) → identity + platforms + `schools: {id,name}[]`.
  - `POST /auth/change-password { current, next }` → bumps `authVersion`, revokes all refresh tokens, enqueues identity sync (Task 5 `enqueueIdentity`).
  - `JwtGuard` + `@CurrentActor()` giving `{ id, role }` for later controllers.
  - Staff forgot password (moved from speaking `account-security` email-code flow, reuse its mail settings and code rules): `POST /auth/forgot { email }` (always 202; staff only) and `POST /auth/reset { email, code, password }` (bumps `authVersion`, revokes refresh tokens, enqueues identity sync). Students get 202 and no email; they use `POST /roster/password-requests` (Task 4).
- Login resolves `account` case-insensitively against `Identity.account` and then `AccountAlias.account`. Ten failures per account in 15 minutes → 429 (same rule as speaking `auth.service.ts`). Disabled identities → 401 with the same message as a wrong password.

- [ ] **Step 1: Write failing tests:** `forgot returns 202 for unknown and student accounts without sending mail`; `reset with a valid code changes the password and bumps authVersion`; `login accepts staff email in any case`; `login accepts a student alias after a school move`; `login rejects a disabled identity with the generic message`; `refresh rotates the cookie token and rejects reuse of the old one`; `change-password bumps authVersion and revokes refresh tokens`; `access token verifies with the public key and carries platforms`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** with bcryptjs cost 12 and `@nestjs/jwt` `{ algorithm: 'RS256', privateKey }`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Checkpoint.**

### Task 3: Access and enablement rules (pure)

**Files:**
- Create: `src/access/rules.ts`
- Test: `src/access/rules.test.ts`

**Interfaces:**
- Produces (pure functions, plain objects in, no Prisma):
  - `classPlatforms(cls: { speakingOverride: boolean|null; writingOverride: boolean|null }, school: { speakingDefault: boolean; writingDefault: boolean }): Platform[]`
  - `platformAccess(identity, activeClasses: Array<{ platforms: Platform[] }>): Platform[]` — staff: from `speakingEnabled`/`writingEnabled`; students: union over active classes.
  - `historyPlatforms(student, pastClasses): Platform[]` — platforms of classes the student was ever in (removed or platform since closed), minus `platformAccess`; used for read-only.
  - `missingTeacherPlatforms(teacher, classPlatforms: Platform[]): Platform[]` — empty means assignable.
  - `canManageClass(actor, cls: { teacherIds: string[] }): boolean` — admin always; teacher if in `teacherIds`.
  - `canSeeSchool(actor, schoolTeacherIds: string[]): boolean`.

- [ ] **Step 1: Write failing tests** covering: override null falls back to school default; override false beats default true; student union (Review Focus 1: speaking-only class + both class → `['speaking','writing']`); student with no active class → `[]`; `historyPlatforms` returns `['writing']` after the only writing class closes writing; `missingTeacherPlatforms({speakingEnabled:false, writingEnabled:true}, ['speaking','writing'])` → `['speaking']`; teacher cannot manage a same-school class they do not teach.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Checkpoint.**

### Task 4: Roster API and tree

**Files:**
- Create: `src/roster/{roster.controller.ts,roster.service.ts,tree.ts,import.ts}`, `src/staff/{staff.controller.ts,staff.service.ts}`
- Test: `src/roster/tree.test.ts`, `src/roster/import.test.ts`, `src/roster/roster.service.test.ts` (Postgres-backed like `speaking/apps/api/src/ai/activity-credit.postgres.test.ts`, skipped when no DB), `src/staff/staff.service.test.ts`

**Interfaces:**
- Consumes: Task 3 rules; Task 5 `enqueueIdentity(id)`, `enqueueClass(id)` (call them after every committed change).
- Produces (all under `JwtGuard`; 403 `{ code }` on rule failures):
  - `GET /roster/tree` → `TreeSchool[]` where `TreeSchool = { id, name, code, speakingDefault, writingDefault, teacherCount, classCount, studentCount, teachers: Array<{ id, name, classes: Array<{ id, name, platforms: Platform[], studentCount }> }> }`. Built by `buildTree(actor, rows): TreeSchool[]` in `tree.ts`; teachers see only schools they belong to and only classes they teach.
  - `GET /roster/classes/:id` → `{ id, name, schoolId, platforms, speakingOverride, writingOverride, teachers: {id,name,lead}[], students: {id, account, name, platforms}[] }`.
  - Admin only: `POST /roster/schools {name, code, speakingDefault, writingDefault}`, `PATCH /roster/schools/:id`, `PUT /roster/schools/:id/teachers/:teacherId`, `DELETE` same, `PATCH /roster/classes/:id/platforms {speakingOverride, writingOverride}`, `POST /roster/students/:id/move {schoolId, studentNumber}` (old account → `AccountAlias`).
  - Admin or teacher in that school: `POST /roster/classes {schoolId, name}` (creator becomes lead teacher; reject `TEACHER_PLATFORM_MISSING` if the school defaults need platforms the creator lacks).
  - Admin or class teacher: `PATCH /roster/classes/:id {name}`, `DELETE /roster/classes/:id` (soft), `PUT /roster/classes/:id/teachers/:teacherId {lead}` (→ `TEACHER_PLATFORM_MISSING { missing: Platform[] }` when `missingTeacherPlatforms` is non-empty; teacher must belong to the school else `TEACHER_NOT_IN_SCHOOL`), `DELETE` same (cannot remove the last lead), `POST /roster/classes/:id/students/import { rows: {studentNumber, name}[], initialPassword }` → `{ created, updated, rejected: {row, code}[] }` via `planImport` in `import.ts`, `POST /roster/classes/:id/students {studentNumber, name, password}`, `PATCH /roster/students/:id {name}`, `DELETE /roster/classes/:id/students/:studentId` (sets `removedAt`), `POST /roster/students/:id/reset-password {password}` (bumps `authVersion`, revokes refresh tokens, resolves open `PasswordRequest`s).
  - Public: `POST /roster/password-requests { account }` (always 202). `GET /roster/password-requests` returns those for students in classes the actor manages (admins: all).
  - Staff accounts (admin only) in `staff.controller.ts`: `GET /staff/tree` → `{ admins: Staff[], unassigned: Staff[], schools: { id, name, teachers: Staff[] }[] }` with `Staff = { id, name, account, role, speakingEnabled, writingEnabled, disabledAt }`; `POST /staff { name, email, password, role, speakingEnabled, writingEnabled, schoolIds }`; `PATCH /staff/:id { name?, role?, speakingEnabled?, writingEnabled?, disabled? }` (turning a platform off is rejected with `TEACHER_PLATFORM_IN_USE { classIds }` while the teacher still teaches a class that needs it).
  - Student account string = `${school.code}-${studentNumber}`, upper-case; `studentNumber` matches `/^[A-Za-z0-9]{1,20}$/`.

- [ ] **Step 1: Write failing tests:**
  - `tree.test.ts`: Review Focus 4 — teacher 林 in schools A and B; A lists only A's class, B only B's; a co-taught class in A appears once under each teacher in A; a teacher actor sees only their schools; admin sees all including schools with no teachers.
  - `import.test.ts`: Review Focus 5 — existing account same school → `updated` with new name and membership; existing in another school → rejected `STUDENT_IN_OTHER_SCHOOL`; duplicate studentNumber within the file → second row rejected `DUPLICATE_IN_FILE`; bad studentNumber → `INVALID_STUDENT_NUMBER`.
  - `roster.service.test.ts` (Postgres): assigning a writing-only teacher to a speaking class → 403 `TEACHER_PLATFORM_MISSING` with `missing: ['speaking']`; teacher cannot read a same-school class they do not teach (403); teacher can reset own student's password and the student's `authVersion` increments; moving a student keeps the old account as an alias.
  - `staff.service.test.ts`: turning off speaking for a teacher who leads a speaking class → `TEACHER_PLATFORM_IN_USE`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Checkpoint.**

### Task 5: Sync outbox and pusher

**Files:**
- Create: `src/sync/{outbox.ts,pusher.ts,platform-client.ts,sync.controller.ts}`
- Test: `src/sync/pusher.test.ts`

**Interfaces:**
- Produces:
  - `enqueueIdentity(tx, identityId)`, `enqueueClass(tx, classId)` — insert a `SyncJob` per enabled platform (identities: every platform the identity can or could use; classes: both platforms always, so a closed platform receives `enabled:false`).
  - Payloads (the internal API contract both platforms implement in Tasks 6–7):
    - `PUT {platformUrl}/internal/roster/identities/:identityId` body `IdentityPush = { role, account, name, authVersion, enabled: boolean, readOnly: boolean, disabled: boolean }` → `{ localId: string }` (pusher stores it in `PlatformLink`).
    - `PUT {platformUrl}/internal/roster/classes/:classId` body `ClassPush = { name, schoolName, enabled: boolean, teachers: { identityId, lead }[], studentIds: string[] }` → `{ localId }`. Sent only after every referenced identity has a `PlatformLink` for that platform (pusher pushes missing identities first).
    - Header `X-Accounts-Internal-Key: ${ACCOUNTS_INTERNAL_KEY}`.
  - `runPusher(client: PlatformClient, now: Date)` processes due jobs; on failure `attempts++`, `nextAttemptAt = now + min(2^attempts, 300) s`, `lastError` saved. A loop runs every 5 s in the service.
  - Admin `POST /sync/resync` enqueues every identity and class; `GET /sync/status` → `{ pending, failing: {platform, kind, refId, lastError}[] }`.

- [ ] **Step 1: Write failing tests** with a fake `PlatformClient`: Review Focus 3 — first push throws, job stays with `attempts 1` and a later `nextAttemptAt`; second run succeeds and sets `doneAt`; class push waits for identity links; `resync` enqueues all rows; closing speaking on a class sends `enabled:false` instead of deleting.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Checkpoint.**

### Task 6: Speaking accepts account center identities

**Files:**
- Create: `speaking/apps/api/src/identity/{identity-token.ts,internal-key.guard.ts,internal-roster.controller.ts,read-only.guard.ts,identity.module.ts}`, migration `speaking/apps/api/prisma/migrations/<ts>_identity_bridge/`
- Modify: `speaking/apps/api/prisma/schema.prisma`, `src/auth/strategies/jwt.strategy.ts`, `src/auth/auth.controller.ts`, `src/auth/account-security.controller.ts`, `src/config/env.ts`, `src/app.module.ts`
- Test: `src/identity/identity-token.test.ts`, `src/identity/internal-roster.postgres.test.ts`

**Interfaces:**
- Consumes: Task 5 payloads; `AccessClaims` shape from Task 2.
- Schema additions: `User.identityId String? @unique @db.Uuid`, `User.identityAuthVersion Int @default(0)`, `User.platformEnabled Boolean @default(true)`, `User.platformReadOnly Boolean @default(false)`; `SpeakingClass.rosterClassId String? @unique @db.Uuid`, `SpeakingClass.platformEnabled Boolean @default(true)`.
- `verifyIdentityToken(token, publicKey): AccessClaims` (RS256, issuer and audience checked).
- `JwtStrategy.validate` now receives identity claims: find `User` by `identityId`; reject 401 when missing, `deletedAt`, `claims.av !== user.identityAuthVersion`, or `!platformEnabled && !platformReadOnly`; return `toAuthUser(user)` plus `readOnly: user.platformReadOnly && !user.platformEnabled`.
- `ReadOnlyGuard` (global): when `request.user.readOnly`, allow only GET/HEAD.
- Internal controller implements the two `PUT` endpoints: identity upsert maps `role` (ADMIN→ADMIN, TEACHER→TEACHER, STUDENT→STUDENT), `email` column = account for staff and `${account.toLowerCase()}@students.aienglishwise.local` for students, random unusable `passwordHash`; class upsert sets `teacherId` to the lead, `ClassTeacher` rows for the others, `ClassMember` rows with `removedAt` for removed students, and `platformEnabled`. Existing rows can be linked by passing `localId` in an optional `?link=` query (for the later production migration).
- Remove routes: `auth/login`, `auth/register`, `auth/refresh`, `auth/admin-switch`, and `account-security` student import, edit, reset-passwords, accounts, requests, change-password, email-code, reset-password, student-reset (roster and passwords now live in the account center). Keep the credits routes.

- [ ] **Step 1: Write failing tests:** a token signed with another key → 401; Review Focus 2 — after an identity push with `authVersion 3`, a token with `av 2` → 401; read-only user POST → 403 and GET → 200; class push with a removed student sets `removedAt`; class push `enabled:false` keeps the class row; pushing the same class twice is idempotent (row counts unchanged).
- [ ] **Step 2: Run** `pnpm --filter @speakingwise/api test` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS, plus `pnpm --filter @speakingwise/api typecheck`. **Step 5: Checkpoint.**

### Task 7: Writing accepts account center identities

**Files:**
- Create: `server/src/identity/{identity-token.ts,internal-key.guard.ts,internal-roster.controller.ts,read-only.guard.ts,identity.module.ts}`, migration `server/prisma/migrations/<ts>_identity_bridge/`
- Modify: `server/prisma/schema.prisma`, `server/src/auth/jwt.strategy.ts`, `server/src/auth/auth.controller.ts`, `server/src/app.module.ts`
- Test: `server/src/identity/identity-token.spec.ts`, `server/src/identity/internal-roster.spec.ts`

**Interfaces:**
- Schema additions: `Teacher.identityId String? @unique`, `Student.identityId String? @unique`, both with `identityAuthVersion Int @default(0)`, `platformEnabled Boolean @default(true)`, `platformReadOnly Boolean @default(false)`; `Class.rosterClassId String? @unique`, `Class.platformEnabled Boolean @default(true)`.
- `JwtStrategy.validate` maps STUDENT claims to `Student` and ADMIN/TEACHER to `Teacher`, applies the same checks as Task 6, and returns the existing shape `{ id, email, role, type }` plus `readOnly`.
- New `GET /api/auth/session` (bearer identity token) → `{ role: 'admin'|'teacher'|'student', teacher? , student? }` in the same shape the old `sign-in` returned, so the client can fill its localStorage keys.
- Internal identity push for students sets `studentId = accountKey = account` (e.g. `KS-1301`); for staff sets `email = account`, `role` = `admin` or `teacher` (keep `viewer` if an admin sets it through `PATCH /staff/:id`).
- Remove routes: `auth/login`, `auth/sign-in`, `auth/student/verify`, `auth/admin-switch`, `auth/student/change-password`, `auth/student/request-reset`, `auth/request-reset`, `auth/reset-password`, `auth/student/reset-requests/:id/resolve`, `students/import`, `students/reset-passwords`, `classes/import`, and class/student create-edit-delete routes in `classes.controller.ts` and `students.controller.ts` (reads stay).

- [ ] **Step 1: Write failing tests** mirroring Task 6 (wrong key, stale `av`, read-only POST, idempotent class push) plus `session returns the student profile for a STUDENT token`.
- [ ] **Step 2: Run** `npm --prefix server test -- identity` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS and `npm --prefix server run build`. **Step 5: Checkpoint.**

### Task 8: Single login page, session, platform switcher

**Files:**
- Modify: `speaking/apps/web/src/features/auth/LoginPage.tsx`, `speaking/apps/web/src/lib/api.ts`, `speaking/apps/web/src/lib/session.ts`, `speaking/apps/web/src/App.tsx`, speaking staff and student layouts (top-left menu), `speaking/packages/i18n/src/dictionaries/{zh-TW,en,vi}.ts`
- Create: `speaking/apps/web/src/features/auth/PlatformSwitcher.tsx`, `speaking/apps/web/src/lib/accounts.ts`, `client/src/accountsSession.ts`
- Modify (writing): `client/src/api.ts`, `client/src/components/Header.tsx`, `client/src/components/Layout.tsx`, `client/src/pages/WritingLoginRedirect.tsx`, `client/src/pages/student/StudentLogin.tsx`, `client/src/pages/student/StudentPassword.tsx`
- Delete: `speaking/apps/web/src/features/auth/AdminSwitchPage.tsx` and its routes
- Test: `speaking/apps/web/src/features/auth/LoginPage.test.tsx`, `speaking/apps/web/src/lib/accounts.test.ts`, `client/src/accountsSession.test.ts`

**Interfaces:**
- `accounts.ts`: `accountsLogin(account, password)`, `accountsRefresh(): Promise<Session|null>`, `accountsLogout()`, `accountsMe()`; `Session = { accessToken, identity: { id, role, name, account, platforms } }`. Speaking `refreshSession` and `authApi.login/logout` delegate to these; the access token is used as the bearer for `/speaking/api`.
- `accountsSession.ts` (writing): `establishWritingSession(accessToken): Promise<'student'|'teacher'|'admin'>` calls `GET /api/auth/session` and fills `token`/`teacher` or `studentToken`/`student` exactly as `LoginPage.tsx` does today; `renewWritingToken(): Promise<string|null>` calls `/accounts/api/auth/refresh` and rewrites whichever token key is in use. `client/src/api.ts` retries once through `renewWritingToken` on 401.
- After login: query `?platform=writing|speaking` (set by the homepage entries and old login URLs). If the requested platform is in `identity.platforms`, go there; otherwise go to the first enabled platform and show the notice key `auth.platformNotEnabled` (zh-TW 「你的班級尚未開通{{platform}}」). No platforms → stay on the login page with `auth.noPlatform`.
- `PlatformSwitcher`: top-left of both apps; shows 口說 and 寫作 only for platforms in `identity.platforms` (plus history-only platforms marked 「僅查看紀錄」); hidden when only one entry. Switching to writing calls `establishWritingSession` then navigates to `/student/exams` or `/teacher/overview`; switching to speaking navigates to `/speaking/` (`/speaking/teaching` for staff).
- `/speaking/writing/login`, `/login` on writing, and `WritingLoginRedirect` all redirect to `/speaking/login?platform=writing`. Remove the Speaking/Writing tabs.

- [ ] **Step 1: Write failing tests:** login page has no platform tabs; a student with only speaking requesting `?platform=writing` lands on speaking with the notice; `renewWritingToken` replaces `studentToken` when the student key is in use; switcher hidden for a single platform.
- [ ] **Step 2: Run** `pnpm --filter @speakingwise/web test` and `npm --prefix client test` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; `pnpm typecheck`; `npm --prefix client run build`. **Step 5: Checkpoint.**

### Task 9: 「班級與學生」tree page and 「平台管理」staff tree

**Files:**
- Create: `speaking/apps/web/src/features/roster/{RosterPage.tsx,RosterTree.tsx,ClassPanel.tsx,SchoolPanel.tsx,ImportStudents.tsx,AssignTeacherDialog.tsx,StaffTreePage.tsx,StaffPanel.tsx,roster-api.ts}`
- Modify: `speaking/packages/ui/src/staff-navigation.ts`, `speaking/apps/web/src/App.tsx`, `client/src/components/Layout.tsx` (writing nav), i18n dictionaries
- Remove from navigation (keep files until Albert agrees to delete): speaking `settings` class/student/password-request pages; writing `ClassManagement.tsx`, `TeacherAccounts.tsx`, `StudentPasswordRequests.tsx`, `PlatformTeacherProvisioning.tsx`
- Test: `speaking/apps/web/src/features/roster/RosterTree.test.tsx`, `AssignTeacherDialog.test.tsx`, `StaffTreePage.test.tsx`

**Interfaces:**
- Consumes: Task 4 endpoints and response types (copy the TS types into `roster-api.ts`).
- Routes: `/speaking/roster` (「班級與學生」, admin and teacher) and `/speaking/roster/staff` (「平台管理 › 帳號」, admin). Writing's 「班級與學生」 and 「平台管理」 menu entries link to these URLs with `?from=writing`; the page shows a 「返回寫作」 link when `from=writing`.
- Layout version A: left tree (school ▸ teacher ▸ class, counts per node, keyboard navigable, `aria-expanded`), right panel for the selection:
  - School (admin): name, code, default platforms, teacher list with add or remove, 「新增班級」.
  - Class: platforms (editable by admin only, otherwise read-only chips), teachers with lead flag and 「加入協同老師」, student table (帳號, 姓名, 口說, 寫作), 「匯入學生名單」 (CSV or pasted rows `學號,姓名`), 「新增學生」, edit name, remove, reset password, pending password requests.
  - `AssignTeacherDialog`: on `TEACHER_PLATFORM_MISSING` show 「這位老師只開通了{{enabled}}」. Admin sees 「幫他加開{{missing}}並指派」 (calls `PATCH /staff/:id` then retries the assignment); teacher sees 「請聯絡管理員開通」.
- Staff tree: nodes 「管理員」, 「尚未加入學校的老師」, then schools ▸ teachers. Teacher panel: platform checkboxes, role, disable, school membership, and both platforms' AI credits using the existing grant APIs (`/speaking/api/account-security/credits/teachers/:id/grants`, writing's existing teacher credit grant API) addressed by the teacher's `PlatformLink.localId` (expose it in `GET /staff/tree` as `speakingLocalId`, `writingLocalId`). 「新增老師」 form with name, email, password, role, 口說/寫作 checkboxes, schools.
- Every panel covers loading, empty and error states.

- [ ] **Step 1: Write failing tests:** tree renders teacher 林 under two schools with the right class each; teacher actor gets no 「新增學校」 button and read-only platform chips; assign dialog shows the admin and teacher variants for `TEACHER_PLATFORM_MISSING`; staff tree shows the two special nodes.
- [ ] **Step 2: Run** `pnpm --filter @speakingwise/web test` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; `pnpm --filter @speakingwise/i18n test` (three dictionaries in sync). **Step 5: Checkpoint.**

### Task 10: Local wipe, reseed and end-to-end check

**Files:**
- Create: `scripts/demo/reset-unified-accounts.cjs` (runs in the `accounts-api` container, calls account center APIs and the platforms' databases), `scripts/demo/README.md` section
- Modify: `scripts/demo/seed-speaking-mock-exams.cjs`, `scripts/demo/seed-speaking-demo.cjs`, `scripts/demo/seed-writing-demo.cjs`, `scripts/demo/seed-writing-mock-class.cjs` (log in through `/accounts/api/auth/login`; classes and students come from the account center), `deploy/hpserver/bootstrap.cjs` local path (create the first admin in the account center instead of each platform), `.secrets/local-docker-accounts.json`, `.secrets/demo-students.json`

**Interfaces:**
- Wipe: in both platform DBs delete attempts, sessions, recordings, scores, class rows, memberships and non-official class-scoped banks' links; delete all users/teachers/students; keep official banks (`classId` null) and exams, reassigning `createdBy` to the new demo teacher's local id; speaking class-scoped banks are dropped (the mock exam script recreates them).
- Seed through the account center API (so pushes happen): admin `admin@aienglishwise.local`, teacher `teacher@aienglishwise.local` (both platforms); school 「示範高中（模擬資料）」 code `DEMO` (both defaults on) with class 「模擬一班」 and students `DEMO-01` to `DEMO-50` named as `scripts/demo/seed-speaking-demo.cjs` NAMES followed by `seed-speaking-mock-exams.cjs` NEW_NAMES; school 「第二示範學校」 code `DEMO2` with a teacher `lin@aienglishwise.local` who also belongs to 示範高中 and leads one class in each; a speaking-only class 「口說體驗班」 in 示範高中 with 5 students. All passwords `demo123!`.
- Then run `seed-speaking-mock-exams.cjs` against the new 模擬一班.

- [ ] **Step 1: Run the reset** `docker exec aienglishwise-local-accounts-api-1 node /tmp/reset-unified-accounts.cjs` → prints counts: identities 58 (3 staff, 55 students), schools 2, classes 4, `GET /sync/status` pending 0 failing 0.
- [ ] **Step 2: Acceptance walk-through** (spec 「驗收方式」), each with the observed result written into the checkpoint:
  - `DEMO-33` / `demo123!` logs in once, switches 口說 ↔ 寫作 without a second login, completes one speaking mock exam and one writing activity.
  - A 口說體驗班 student sees no 寫作 in the switcher; `GET /api/student/...` on writing with that token → 401.
  - Change `DEMO-33`'s password; the old token fails on both platforms; the new password works on both.
  - `lin@` sees only 林's classes, the right one under each school; `teacher@` cannot see 林's classes.
  - Stop `speaking-api`, rename 模擬一班 in the account center, start it again; within 5 minutes or after `POST /sync/resync` the speaking class name matches.
- [ ] **Step 3: Run all test suites:** `pnpm --filter @speakingwise/accounts test`, `pnpm --filter @speakingwise/api test`, `pnpm --filter @speakingwise/web test`, `npm --prefix server test`, `npm --prefix client test` → all PASS.
- [ ] **Step 4: Checkpoint** — full file list for Albert to approve with 「送出」.
