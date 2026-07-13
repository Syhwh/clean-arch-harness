# Architecture Constitution

> This file is the **source of truth** for how code is structured in this project.
> Every harness skill and subagent MUST read it before planning, scaffolding,
> implementing, or verifying. It is stack-independent; the resolved stack choices
> live in `.harness/stack.yaml`. When code and constitution disagree, the
> constitution wins — fix the code or, deliberately, amend this file.

## 0. Non-negotiables (a change that violates these is rejected)

1. **Dependencies point inward.** `domain/` and `application/` import no framework
   — no express, no mongoose, no pino, no react. Infrastructure depends on the
   application; never the reverse.
2. **The domain is pure.** Business rules are pure functions/objects over plain
   types. No I/O, no `Date.now()`/`Math.random()` inside the domain — time and ids
   arrive through injected `Clock` / `IdGenerator` ports.
3. **Every mutating use case is authorized per-resource**, not just per-route, and
   authorization is a pure policy function in the application layer.
4. **Every write that emits an event does so atomically** with the state change
   (transactional outbox) — never emit-then-save or save-then-emit.
5. **Tests are colocated** with the code they test (`*.test.ts` beside the unit;
   `*.itest.ts` for real-infrastructure tests) and assert observable contracts,
   not internals.
6. **Strict TDD.** A failing test exists and is shown to fail before the
   implementation that satisfies it is written. No exceptions for "trivial" code.

## 1. Layering (hexagonal / ports & adapters)

```
presentation/   HTTP edge: routes -> controller -> zod schema -> error translator
    | plain command/query objects
application/    commands/ queries/ policies/ events/ errors/ ports/ (interfaces)
    | calls pure domain functions
domain/         entity, lifecycle (FSM), repository port — zero framework, zero I/O
    ^ implemented by
infrastructure/ mongo repositories, units of work, outbox model+processor, system adapters
root:           <module>.module.ts — composition root, createXModule(deps) factory
```

- **Ports are interfaces owned by the application/domain layer.** Adapters in
  `infrastructure/` implement them. A use case depends on the port, never the adapter.
- **The composition root has no import-time side effects.** `createXModule(deps)`
  builds and injects the object graph; `server.ts` calls it. Importing a module in
  a test must not connect to a database or start a poller.

## 2. CQRS (pragmatic — separate models, same database)

- **Command side:** a narrow domain repository whose only job is to *rehydrate the
  aggregate* (`findById(id, organizationId)`), plus focused **unit-of-work** ports
  for writes (`commitReport`, `commitTransition`, ...). There is no generic
  `save()`/`update()`/`delete()` — each write is an intention-revealing method that
  carries its own concurrency guard and event.
- **Query side:** a separate `XQueryRepository` returning screen-shaped read models,
  never the domain entity.
- Do NOT event-source, add a generic repository, or introduce a DI container for a
  graph this small. Add abstraction only where it pays.

## 3. Aggregates & boundaries

- A thing with its own identity, lifecycle, and concurrency is its own aggregate —
  reference it by id, do not embed it as a mutable collection on another aggregate.
- One aggregate per transaction. When a cross-aggregate invariant must hold
  (e.g. "no child writes on an archived parent"), enforce it at the boundary by
  conditionally writing the parent document inside the child's transaction.

## 4. Concurrency & correctness

- **Optimistic concurrency** on every entity update: filter on `version` (and any
  status precondition); a lost update surfaces as a typed `ConcurrencyError` (-> 409),
  never silent last-write-wins.
- **Write-skew awareness.** MongoDB transactions are snapshot-isolated: a multi-row
  invariant (e.g. "at least one active admin") is NOT protected by a bare
  transaction. Force a write conflict on a shared document (an epoch counter, a
  `$currentDate` touch) so concurrent transactions serialize.
- **Idempotency.** Event handlers run under at-least-once delivery — every handler
  must be idempotent (keyed upserts on `eventId`), and "idempotent insert != idempotent
  side effect": external effects (email) carry their own per-row delivery state so a
  retry resends rather than skips.

## 5. Errors

- Domain and application errors are framework-free and carry a stable `code`.
- They get HTTP meaning ONLY in a presentation-layer translator (application code
  never returns a status). Unhandled/unknown -> 500 with no internal leakage.

## 6. Security defaults (fail-closed)

- Secrets and config parsed and validated at boot (zod); the process **refuses to
  start** on an insecure production config (dev JWT secret, non-replica-set Mongo,
  credential-logging mail transport in prod).
- Passwords: argon2id. Access token short-lived (JWT, ~15m) + rotating refresh with
  reuse detection; refresh token in an httpOnly, SameSite=Strict, path-scoped cookie.
- Authorization enforced per-resource. Cross-tenant reads return *not found*, never
  *forbidden* — record existence never leaks. Multi-tenancy: every query is
  organization-scoped.
- helmet, CORS allow-list, rate limiting (a stricter limiter on credential endpoints),
  request body size limits, `x-powered-by` disabled.

## 7. Observability & operations

- Structured logging (pino) with a per-request id propagated end to end.
- Prometheus `/metrics` for the things that fail silently (queue depth, event lag,
  retries, dead letters). Anything that can accumulate silently gets a metric.
- Bounded graceful shutdown (force-exit timeout); startup health/boot checks.

## 8. Naming & shape conventions

- Use cases and composition roots: **factory functions** `createX(deps) => (cmd) => ...`.
- Infrastructure adapters: **classes** implementing a port.
- Files kebab-case; one use case per file; ports in `application/ports/`.
- Shared request/response types live once in the `contracts` package as zod schemas;
  both API and web import them. Runtime-validate at every boundary (`schema.parse`).

## 9. Testing regime (gates)

- **Strict TDD** (see §0.6).
- Unit tests use fakes/ports and injected clock+ids for determinism; assert contracts.
- **Real-infrastructure `*.itest.ts`** against actual dependencies (replica-set Mongo)
  for concurrency- and persistence-critical code — mocks cannot prove these.
- CI gates (all blocking): `eslint --max-warnings 0`, typecheck, coverage floors,
  both builds, integration suite, e2e. Contracts build before the apps.
- **Architecture fitness**: dependency-direction is checked automatically, not by
  opinion (domain/application import no framework).

---

_Amendments: change this file deliberately in its own commit with a rationale. The
harness re-reads it every run, so an amendment changes all future generated code._
