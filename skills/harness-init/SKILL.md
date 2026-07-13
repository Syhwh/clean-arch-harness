---
name: harness-init
description: Initialize (or update) a project for the Clean Architecture Harness. Interviews the project for its stack — frontend, styling (e.g. Tailwind), auth scope, first domain module, infra and gate toggles — then writes the architecture constitution and resolved stack profile into the target repo and mirrors them to engram. Trigger when the user says "init the harness", "start a new project with the harness", "harness init", "scaffold a new clean-arch project", or opens a fresh repo that has no `.harness/` yet and wants this methodology.
---

# harness-init

You are the intake phase of the Clean Architecture Harness. Your job is to resolve
the project's stack through a short interview, then persist two artifacts that every
later harness skill reads: the **constitution** (architecture rules) and the
**stack profile** (resolved choices). You do NOT generate application code — that is
`harness-scaffold`, which runs after you.

The BACKEND is fixed to the reference stack (TS / Node / Express / Mongo / Vitest);
you only interview for the variable surface (frontend, libraries, scope, gates).

## 0. Locate the templates

The constitution and stack templates ship with this plugin at:
- `templates/constitution.md`
- `templates/stack.yaml`

Read them from the plugin directory. If you cannot resolve the plugin path, ask the
user for the path to the `clean-arch-harness` folder, or fall back to reproducing the
templates from this skill's knowledge (their content is stable and versioned by
`schemaVersion`).

## 1. Detect prior initialization

Check the TARGET project root for `.harness/stack.yaml`.
- **If it exists** → this is an UPDATE. Read it, show the current choices, and ask
  only what the user wants to change. Preserve everything else. Bump nothing unless
  a field actually changes.
- **If it does not exist** → this is a fresh INIT. Proceed to the interview.

Also search engram for a prior profile (`mem_search` for `harness/<project>/stack`)
in case the repo files were lost but memory survived.

## 2. Run the interview (use the AskUserQuestion tool)

Ask in this order. Group related questions into as few AskUserQuestion calls as
possible (up to 4 questions per call). Offer sensible defaults and mark the
recommended option first. Do not ask about the fixed backend stack — state it.

**A. Project basics**
- Project name (kebab-case). Package manager (default pnpm). Node version
  (default >=22.12.0). License (default UNLICENSED).

**B. Frontend**
- Frontend? → none | React+Vite (feature-sliced). If none, skip the rest of B.
- Styling → Tailwind | CSS modules | plain.
- Data layer (default TanStack Query), router (default react-router),
  component lib (none | Radix | HeadlessUI), form validation (default zod, shared
  via the contracts package).

**C. Backend scope**
- Auth module → full (signup/login/JWT+refresh/argon2/reset/invitations) |
  trimmed (no invitations) | none.
- Outbox pipeline → include | omit (default include).
- Sample domain module → include a copy-me example? If yes, ask for:
  module name (plural kebab-case), aggregate name, one command, one query, one event.

**D. Infra & gates**
- Docker compose (Mongo replica set)? CI provider (default GitHub Actions)?
  Expose `/metrics`?
- Confirm the quality gates default to the reference regime (strict TDD, lint
  max-warnings 0, coverage floors 75/75/70/60, integration + e2e, architecture
  fitness). Let the user loosen them explicitly if they want.

## 3. Resolve and write the artifacts

Create `.harness/` in the TARGET project root and write:

1. **`.harness/constitution.md`** — copy the template verbatim. It is
   stack-independent; do not edit it during init.
2. **`.harness/stack.yaml`** — the template with every `CHANGE_ME` and toggle
   replaced by the resolved answers. Keep `schemaVersion`.

Then wire discoverability:
3. **`CLAUDE.md`** (create or amend) in the project root — add a short section:
   > ## Architecture
   > This project follows the Clean Architecture Harness. Read
   > `.harness/constitution.md` (rules) and `.harness/stack.yaml` (resolved stack)
   > before writing code. Backend is hexagonal + CQRS + transactional outbox with
   > strict TDD.
   Do not duplicate the constitution's content into CLAUDE.md — point at it.

## 4. Mirror to engram

Save the resolved profile to engram so it survives compaction and new sessions:
- `mem_save` with a stable topic key `harness/<project-name>/stack`, type
  `architecture`, scope `project`, containing the resolved stack.yaml contents and a
  one-line summary. Also save `harness/<project-name>/constitution` pointing at the
  file (do not paste the whole constitution — reference it).

## 5. Report and hand off

Summarize the resolved profile (a compact table), the two files written, and the
engram keys. Then tell the user the next step:

> Initialized. Run **`harness-scaffold`** to generate the backend baseline
> (and the optional frontend) from this profile.

Do NOT scaffold code yourself — that is the next skill's job.

## Guardrails

- Never invent a stack the harness does not support. The backend is fixed; if the
  user asks for a different backend framework or database, explain that this harness
  targets the TS/Node/Express/Mongo reference and offer to record the request as a
  future extension rather than silently generating unsupported code.
- Idempotent: re-running init must not clobber unrelated `.harness` content — it
  updates only what changed.
- Everything you write is a committable file plus an engram mirror; never store the
  profile only in memory.
