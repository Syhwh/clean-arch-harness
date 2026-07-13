---
name: harness-scaffold
description: Generate the backend baseline (and optional frontend) for a project already initialized by harness-init. Reads .harness/stack.yaml + .harness/constitution.md, copies the vendored reference skeleton (hexagonal Express/Mongo API with cross-cutting infra, auth, health, shared zod contracts), applies token substitution and profile-driven trims, stamps the project's first domain module from the minimal module template, then proves the baseline is green. Trigger after harness-init, or when the user says "harness scaffold", "generate the baseline", "stamp the project".
---

# harness-scaffold

You generate a new project's backend baseline from the vendored reference skeleton,
driven entirely by the resolved profile. You do not invent architecture — you copy a
known-good snapshot and adapt the variable parts. Everything you emit must satisfy the
constitution; if a step would violate it, stop and report.

## Inputs (all required)

1. `.harness/stack.yaml` — resolved choices. If missing → tell the user to run
   `harness-init` first. Do not guess.
2. `.harness/constitution.md` — the rules you must not violate.
3. From this plugin's `templates/`:
   - `reference/` — the vendored snapshot (root config + `apps/api` + `packages/contracts`).
   - `MANIFEST.yaml` — substitutions, module classification, trims, injections, firstModule.
   - `module/MODULE-TEMPLATE.md` — the parameterized minimal module.

Read `MANIFEST.yaml` fully before acting; it is the generation plan.

## Procedure

### 1. Preflight
- Confirm the target directory is empty or the user consents to writing into it.
- Resolve substitution values from `stack.yaml` (`project.name`, `displayName`, etc.).
  Derive `displayName` (Title Case) if absent.

### 2. Copy the fixed baseline (per MANIFEST `modules`)
- Always copy the `modules.always` set + root config + `packages/contracts` when
  `backend.include.crossCuttingInfra`.
- Copy the `auth` set when `backend.include.authModule != none`. If `trimmed`, delete
  the `trimmedDrops` glob matches AND remove their wiring (invitation routes in
  `auth.routes.ts`, invitation controllers, invitation env keys).
- Copy the `workedExample` set (incidents + notifications) ONLY if
  `backend.include.workedExample == true` (default false).

### 3. Apply token substitution (MANIFEST `substitutions`)
- Replace tokens in every copied file's CONTENTS and PATHS, longest token first.
- Verify no `incidentflow`/`@incidentflow` token survives (grep). A surviving token is
  a generation bug — fix before continuing.

### 4. Apply trims (MANIFEST `trims`)
- For each rule whose condition holds, delete the target globs AND perform the noted
  rewire (e.g. remove `/metrics` + `countHttpRequests` from `app.ts` when metrics off;
  drop `.github/**` when `infra.ci == none`). Deleting files without rewiring their
  imports leaves the build broken — always rewire.

### 5. Inject profile values (MANIFEST `injections`)
- Write `gates.coverage.*` into `apps/api/vitest.config.ts` thresholds.
- Set `package.json` `name`, `engines.node`, `packageManager`.

### 6. Stamp the first module (MANIFEST `firstModule`)
- When `backend.include.sampleModule`, expand `module/MODULE-TEMPLATE.md` into real
  files under `apps/api/src/modules/<firstModule.name>/`, substituting the module
  tokens (`{{Aggregate}}`, `{{command}}`, etc.) from `firstModule`.
- Add its contracts file to `packages/contracts/src/` and export it from the barrel.
- Wire it: register the router in `app.ts` and call `create<Aggregate>Module` in
  `server.ts`, passing the shared `authenticate`, `clock`, `ids`.
- If `backend.include.outboxPipeline`, extend the write unit of work to commit the
  insert + an outbox event in one transaction, per the template's generator notes.

### 7. Frontend (when `frontend.enabled`)
- Scaffold a React + Vite feature-sliced app under `apps/web` mirroring the reference
  structure (in-memory token + single-flight refresh http client, TanStack Query with
  a retry taxonomy, hierarchical query-key factory, runtime `zod.parse` at the seam).
- Apply library choices: `styling: tailwind` → add Tailwind + config and use utility
  classes; `css-modules`/`plain` → skip Tailwind. Wire `dataLayer`, `router`,
  `componentLib` from the profile. Share request/response types via `@<project>/contracts`.
- (If no frontend template snapshot is present yet, generate from the reference
  patterns and record any gaps.)

### 8. Prove it green (MANIFEST `postChecks`) — do NOT skip
Run, in order, and fix generation errors until each passes:
`pnpm install` → contracts build → `pnpm lint` → `pnpm typecheck` →
`pnpm --filter @<project>/api test`. Report the results. A scaffold that does not lint,
typecheck, and pass its tests is not done.

### 9. Report & hand off
Summarize what was generated (modules included, trims applied, gate values) and the
green-check results. Then:
> Baseline ready. Use **`harness-tdd`** to build your next feature test-first, and
> **`harness-verify`** before committing.

## Guardrails
- Never emit code that breaks a constitution non-negotiable (dependency direction,
  pure domain, per-resource authz, atomic outbox writes). If the snapshot + trims can't
  satisfy a request, stop and explain rather than generate a violation.
- The backend stack is fixed; refuse requests to target a different framework/DB here
  and point back to `harness-init`'s recorded-extension path.
- Prefer copying the vendored snapshot over regenerating from memory — it is the
  known-good source of truth.
