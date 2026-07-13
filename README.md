# Clean Architecture Harness

A reusable Claude Code harness that scaffolds and grows projects in a proven
**hexagonal + CQRS + transactional-outbox + strict-TDD** style, derived from the
IncidentFlow reference implementation. Point it at a new (or existing) repo, answer a
short interview about your stack, and it stamps a production-shaped backend baseline —
then keeps every future feature honest against the same rules.

The **backend is fixed** to the reference stack (TypeScript / Node / Express 5 /
MongoDB / Vitest). The **frontend and libraries are variable**, resolved per project
at intake (e.g. React + Vite, Tailwind or not).

## The pipeline

```
harness-init  ->  harness-scaffold  ->  harness-tdd  ->  harness-verify
 (interview)       (stamp baseline)      (red-green-       (gates +
  + persist         from the profile      refactor)         fitness checks)
  constitution
  + stack.yaml
```

1. **`harness-init`** — interviews the project (frontend, styling, auth scope, first
   domain module, infra & gate toggles), then writes `.harness/constitution.md`
   (architecture rules) and `.harness/stack.yaml` (resolved choices) into the target
   repo and mirrors them to engram. **Implemented.**
2. **`harness-scaffold`** — reads the profile and generates the pnpm monorepo:
   hexagonal Express/Mongo API with cross-cutting infra (fail-closed config, pino
   logging, helmet/cors/rate-limit, error handler, health, metrics, graceful
   shutdown), the chosen auth module, the outbox pipeline, a copy-me sample domain
   module, shared zod contracts, CI, Docker compose, and an optional React frontend.
   Drives off a vendored reference snapshot + `MANIFEST.yaml` + the minimal module
   template, then proves the baseline green. **Implemented (backend; frontend gen
   from patterns).**
3. **`harness-tdd`** — implements each task strict test-first (failing test shown
   before code), colocated tests, injected clock/ids, real-infra `*.itest.ts` for
   concurrency/persistence code. _Planned._
4. **`harness-verify`** — runs the gates (lint max-warnings 0, typecheck, coverage
   floors, integration, e2e) plus automated architecture-fitness checks, and blocks
   on violations. _Planned._

## What gets persisted per project

- **`.harness/constitution.md`** — stack-independent architecture rules. The source
  of truth; every skill reads it each run.
- **`.harness/stack.yaml`** — the resolved stack + library + gate choices.
- **`CLAUDE.md`** — points agents at both.
- **engram** — the profile mirrored under `harness/<project>/stack` so it survives
  compaction and new sessions.

## Layout

```
clean-arch-harness/
  .claude-plugin/plugin.json     plugin manifest
  skills/
    harness-init/SKILL.md        interview + persist   (implemented)
    harness-scaffold/SKILL.md    generate baseline     (planned)
    harness-tdd/SKILL.md         test-first implement  (planned)
    harness-verify/SKILL.md      gates + fitness       (planned)
  templates/
    constitution.md              the architecture rules stamped into each project
    stack.yaml                   the resolved-choices schema, filled at init
```

## Install

Add this folder as a Claude Code plugin (or symlink `skills/*` into a project's
`.claude/skills/`). Then, in a target repo, run **`harness-init`** and answer the
interview.

## Status

- [x] Foundation: plugin manifest, constitution, stack profile, `harness-init`
- [x] `harness-scaffold` — vendored reference snapshot (204 files) + `MANIFEST.yaml`
      generation plan + parameterized minimal module template + full skill spec
- [ ] `harness-tdd` — the strict red-green-refactor loop
- [ ] `harness-verify` — gates + automated fitness checks
- [ ] Frontend template snapshot (React + Tailwind/CSS variants)
- [ ] Orchestrator skill to run the full pipeline end to end

## Template sources

```
templates/
  constitution.md            stamped into each project as .harness/constitution.md
  stack.yaml                 the resolved-choices schema, filled at init
  MANIFEST.yaml              generation plan: substitutions, module map, trims, injections
  reference/                 vendored known-good snapshot of the reference backend
                             (root config + apps/api + packages/contracts)
  module/MODULE-TEMPLATE.md  parameterized minimal vertical slice for a new aggregate
```

## Provenance

The constitution and baseline encode the patterns audited in the IncidentFlow
reference repo: pure domain FSMs, per-resource authorization, optimistic concurrency
with write-skew defense, the transactional outbox (atomic writes, at-least-once
idempotent handlers), fail-closed security config, and colocated strict-TDD tests.
