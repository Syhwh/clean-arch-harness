---
name: harness-tdd
description: Implement a task from a plan under strict red-green-refactor TDD, following the project's constitution. Writes the failing test first and shows it fail, then the minimal implementation to green, then refactors — colocated tests, injected clock/ids for determinism, fakes over mocks, real-infra *.itest.ts for concurrency/persistence code. Trigger when the user says "implement this task", "harness tdd", "build this feature test-first", after a plan/spec exists.
---

# harness-tdd  (STATUS: planned — not yet implemented)

> Third phase. Placeholder so the pipeline is legible. Build after harness-scaffold.

## Contract (when implemented)

**Reads (required):** `.harness/constitution.md`, `.harness/stack.yaml`, and the task
list / spec for the feature.

**Loop, per task (non-negotiable order):**
1. Write the failing test that encodes the task's observable contract. RUN it, show
   it fail (red). No implementation exists yet.
2. Write the minimal code to pass. RUN, show green.
3. Refactor toward the constitution's shape (ports, pure domain, unit-of-work writes,
   error translation) with tests staying green.
4. For concurrency/persistence-critical behavior, add a real-infrastructure
   `*.itest.ts` against replica-set Mongo — a mock cannot prove it.

**Rules:** never write implementation before a failing test exists for it; assert
contracts not internals; keep domain pure; every mutating use case gets a
per-resource authorization test and a failure-mode test, not just the happy path.

**Hands off to:** `harness-verify`.
