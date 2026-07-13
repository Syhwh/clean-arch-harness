---
name: harness-verify
description: Verify a change against the project's constitution and quality gates. Runs lint (max-warnings 0), typecheck, tests with coverage floors, integration and e2e suites, and an architecture-fitness pass (dependency direction, no framework in domain, per-resource authorization, idempotent handlers, atomic outbox writes). Reports CRITICAL/WARNING/SUGGESTION and blocks on violations. Trigger when the user says "harness verify", "check adherence", "does this follow the architecture", or after implementation completes.
---

# harness-verify  (STATUS: planned — not yet implemented)

> Fourth phase. Placeholder so the pipeline is legible. Build after harness-tdd.

## Contract (when implemented)

**Reads:** `.harness/constitution.md`, `.harness/stack.yaml`, the diff/branch.

**Runs (all blocking, per `gates`):**
- `eslint --max-warnings 0`, typecheck (all workspaces), tests + coverage floors,
  `*.itest.ts` against real Mongo, e2e.
- Contracts build before the apps.

**Architecture-fitness checks (automated, not opinion):**
- No `domain/` or `application/` file imports express / mongoose / pino / react.
- Dependencies point inward (infrastructure -> application -> domain only).
- Every mutating use case calls a pure authorization policy.
- Event handlers are idempotent (keyed upsert on eventId); outbox writes are atomic
  with state changes.
- No generic `save/update/delete` on command repositories; writes go through
  unit-of-work ports.

**Output:** findings ranked CRITICAL / WARNING / SUGGESTION, each with a file:line
and the constitution clause it violates. CRITICAL blocks the change.
