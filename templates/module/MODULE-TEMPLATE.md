# Minimal Module Template (parameterized vertical slice)

A complete, constitution-compliant hexagonal module for ONE aggregate: a create
command, a list query, optimistic-concurrency-ready persistence, per-resource
authorization, and a colocated strict-TDD test. `harness-scaffold` stamps this as the
project's `firstModule`; `harness-tdd`/`harness-scaffold` reuse it to add new modules.

Replace tokens throughout (paths and contents):

| token | form | example |
|---|---|---|
| `{{module}}` | kebab plural (dir) | `orders` |
| `{{Aggregate}}` | PascalCase | `Order` |
| `{{aggregate}}` | camelCase | `order` |
| `{{command}}` / `{{Command}}` | verb | `placeOrder` / `PlaceOrder` |
| `{{query}}` | verb | `listOrders` |
| `{{event}}` | dotted | `order.placed` |

Target path: `apps/api/src/modules/{{module}}/`

---

### domain/{{aggregate}}.entity.ts
```ts
import type { {{Aggregate}}Status } from '@{{project}}/contracts';

export interface {{Aggregate}} {
  id: string;
  version: number;               // optimistic concurrency
  organizationId: string;        // multi-tenancy: every row is org-scoped
  title: string;
  status: {{Aggregate}}Status;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export type Create{{Aggregate}}Input = Omit<
  {{Aggregate}},
  'id' | 'version' | 'status' | 'createdAt' | 'updatedAt'
>;
```

### domain/{{aggregate}}.rules.ts
```ts
import type { Create{{Aggregate}}Input, {{Aggregate}} } from './{{aggregate}}.entity.js';

/** Pure creation rule — no I/O, no framework. Ids/timestamps arrive via ports. */
export const create{{Aggregate}} = (
  input: Create{{Aggregate}}Input,
  id: string,
  now: Date,
): {{Aggregate}} => ({
  id,
  version: 0,
  organizationId: input.organizationId,
  title: input.title,
  status: 'open',
  createdBy: input.createdBy,
  createdAt: now,
  updatedAt: now,
});
```

### domain/{{aggregate}}.repository.ts
```ts
import type { {{Aggregate}} } from './{{aggregate}}.entity.js';

/** Command-side port: rehydrate the aggregate to change it. No generic CRUD. */
export interface {{Aggregate}}Repository {
  findById(id: string, organizationId: string): Promise<{{Aggregate}} | null>;
}
```

### application/errors/{{aggregate}}.errors.ts
```ts
export class {{Aggregate}}NotFoundError extends Error {
  readonly code = '{{AGGREGATE}}_NOT_FOUND';
  constructor() { super('{{Aggregate}} not found.'); this.name = '{{Aggregate}}NotFoundError'; }
}
export class {{Aggregate}}ActionForbiddenError extends Error {
  readonly code = '{{AGGREGATE}}_FORBIDDEN';
  constructor() { super('Not allowed.'); this.name = '{{Aggregate}}ActionForbiddenError'; }
}
```

### application/ports/system.ts
```ts
export interface Clock { now(): Date; }
export interface IdGenerator { next(): string; }
```

### application/ports/{{aggregate}}-write.unit-of-work.ts
```ts
import type { {{Aggregate}} } from '../../domain/{{aggregate}}.entity.js';

/** Focused write: persist the new aggregate (and, when events exist, its outbox
 *  event) atomically. No generic save(). */
export interface {{Aggregate}}WriteUnitOfWork {
  commitCreate(input: { {{aggregate}}: {{Aggregate}} }): Promise<{{Aggregate}}>;
}
```

### application/queries/{{aggregate}}-query.repository.ts
```ts
export interface {{Aggregate}}ListItem {
  id: string; title: string; status: string; createdAt: Date;
}
export interface List{{Aggregate}}Criteria {
  organizationId: string; page: number; pageSize: number;
}
export interface {{Aggregate}}ListPage { items: {{Aggregate}}ListItem[]; totalItems: number; }

export interface {{Aggregate}}QueryRepository {
  list(criteria: List{{Aggregate}}Criteria): Promise<{{Aggregate}}ListPage>;
}
```

### application/commands/{{command}}.ts
```ts
import { create{{Aggregate}} } from '../../domain/{{aggregate}}.rules.js';
import type { {{Aggregate}}WriteUnitOfWork } from '../ports/{{aggregate}}-write.unit-of-work.js';
import type { Clock, IdGenerator } from '../ports/system.js';
import { {{Aggregate}}ActionForbiddenError } from '../errors/{{aggregate}}.errors.js';

export interface {{Command}}Command {
  organizationId: string;
  actorId: string;
  actorRole: 'organization_admin' | 'member' | 'viewer';
  title: string;
}

interface Deps {
  unitOfWork: {{Aggregate}}WriteUnitOfWork;
  clock: Clock;
  ids: IdGenerator;
}

/** Load-decide-commit: authorize (pure), build via domain rule, commit atomically. */
export const create{{Command}} = (deps: Deps) => async (command: {{Command}}Command) => {
  if (command.actorRole === 'viewer') throw new {{Aggregate}}ActionForbiddenError();

  const {{aggregate}} = create{{Aggregate}}(
    { organizationId: command.organizationId, title: command.title, createdBy: command.actorId },
    deps.ids.next(),
    deps.clock.now(),
  );
  return deps.unitOfWork.commitCreate({ {{aggregate}} });
};

export type {{Command}} = ReturnType<typeof create{{Command}}>;
```

### application/commands/{{command}}.test.ts
```ts
import { describe, expect, it } from 'vitest';
import { create{{Command}} } from './{{command}}.js';
import type { {{Aggregate}} } from '../../domain/{{aggregate}}.entity.js';
import { {{Aggregate}}ActionForbiddenError } from '../errors/{{aggregate}}.errors.js';

const fixedClock = { now: () => new Date('2026-01-01T00:00:00.000Z') };
const fixedIds = { next: () => 'id-1' };

describe('{{command}}', () => {
  it('creates an aggregate through the unit of work', async () => {
    let committed: {{Aggregate}} | undefined;
    const uow = { commitCreate: async ({ {{aggregate}} }: { {{aggregate}}: {{Aggregate}} }) => (committed = {{aggregate}}) };
    const run = create{{Command}}({ unitOfWork: uow, clock: fixedClock, ids: fixedIds });

    await run({ organizationId: 'org-1', actorId: 'u-1', actorRole: 'member', title: 'x' });

    expect(committed).toMatchObject({ id: 'id-1', version: 0, status: 'open', organizationId: 'org-1' });
  });

  it('forbids viewers', async () => {
    const uow = { commitCreate: async () => { throw new Error('should not commit'); } };
    const run = create{{Command}}({ unitOfWork: uow, clock: fixedClock, ids: fixedIds });
    await expect(
      run({ organizationId: 'org-1', actorId: 'u-1', actorRole: 'viewer', title: 'x' }),
    ).rejects.toBeInstanceOf({{Aggregate}}ActionForbiddenError);
  });
});
```

### application/queries/{{query}}.ts
```ts
import type { {{Aggregate}}QueryRepository, {{Aggregate}}ListPage } from './{{aggregate}}-query.repository.js';

export const create{{Query}} =
  (repo: {{Aggregate}}QueryRepository) =>
  (criteria: { organizationId: string; page: number; pageSize: number }): Promise<{{Aggregate}}ListPage> =>
    repo.list(criteria);
```

### infrastructure/persistence/{{aggregate}}.model.ts
```ts
import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const {{aggregate}}Schema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, required: true, index: true },
    title: { type: String, required: true, trim: true },
    status: { type: String, enum: ['open', 'closed'], default: 'open', required: true },
    createdBy: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true, optimisticConcurrency: true }, // maintains __v for lost-update defense
);
{{aggregate}}Schema.index({ organizationId: 1, createdAt: -1 });

export type {{Aggregate}}Document = InferSchemaType<typeof {{aggregate}}Schema>;
export const {{Aggregate}}Model: Model<{{Aggregate}}Document> =
  (mongoose.models.{{Aggregate}} as Model<{{Aggregate}}Document> | undefined) ??
  mongoose.model<{{Aggregate}}Document>('{{Aggregate}}', {{aggregate}}Schema);
```

### infrastructure/persistence/mongo-{{aggregate}}.repository.ts
```ts
import { Types } from 'mongoose';
import type { {{Aggregate}} } from '../../domain/{{aggregate}}.entity.js';
import type { {{Aggregate}}Repository } from '../../domain/{{aggregate}}.repository.js';
import { {{Aggregate}}Model } from './{{aggregate}}.model.js';

export class Mongo{{Aggregate}}Repository implements {{Aggregate}}Repository {
  async findById(id: string, organizationId: string): Promise<{{Aggregate}} | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const doc = await {{Aggregate}}Model.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(organizationId), // org-scoped: cross-tenant => not found
    }).lean().exec();
    if (!doc) return null;
    return {
      id: doc._id.toString(), version: doc.__v, organizationId: doc.organizationId.toString(),
      title: doc.title, status: doc.status as {{Aggregate}}['status'], createdBy: doc.createdBy.toString(),
      createdAt: doc.createdAt, updatedAt: doc.updatedAt,
    };
  }
}
```

### infrastructure/persistence/mongo-{{aggregate}}-write.unit-of-work.ts
```ts
import { Types } from 'mongoose';
import type { {{Aggregate}} } from '../../domain/{{aggregate}}.entity.js';
import type { {{Aggregate}}WriteUnitOfWork } from '../../application/ports/{{aggregate}}-write.unit-of-work.js';
import { {{Aggregate}}Model } from './{{aggregate}}.model.js';

export class Mongo{{Aggregate}}WriteUnitOfWork implements {{Aggregate}}WriteUnitOfWork {
  // When the module emits domain events, wrap the insert + outbox write in one
  // session.withTransaction(...) so they commit atomically. Minimal template: single insert.
  async commitCreate(input: { {{aggregate}}: {{Aggregate}} }): Promise<{{Aggregate}}> {
    const created = await {{Aggregate}}Model.create({
      _id: new Types.ObjectId(input.{{aggregate}}.id),
      organizationId: new Types.ObjectId(input.{{aggregate}}.organizationId),
      title: input.{{aggregate}}.title,
      createdBy: new Types.ObjectId(input.{{aggregate}}.createdBy),
    });
    return { ...input.{{aggregate}}, version: created.__v };
  }
}
```

### infrastructure/persistence/mongo-{{aggregate}}-query.repository.ts
```ts
import { Types } from 'mongoose';
import type {
  {{Aggregate}}QueryRepository, {{Aggregate}}ListPage, List{{Aggregate}}Criteria,
} from '../../application/queries/{{aggregate}}-query.repository.js';
import { {{Aggregate}}Model } from './{{aggregate}}.model.js';

export class Mongo{{Aggregate}}QueryRepository implements {{Aggregate}}QueryRepository {
  async list(criteria: List{{Aggregate}}Criteria): Promise<{{Aggregate}}ListPage> {
    const filter = { organizationId: new Types.ObjectId(criteria.organizationId) };
    const [docs, totalItems] = await Promise.all([
      {{Aggregate}}Model.find(filter).sort({ createdAt: -1, _id: -1 })
        .skip((criteria.page - 1) * criteria.pageSize).limit(criteria.pageSize).lean().exec(),
      {{Aggregate}}Model.countDocuments(filter).exec(),
    ]);
    return {
      items: docs.map((d) => ({ id: d._id.toString(), title: d.title, status: d.status, createdAt: d.createdAt })),
      totalItems,
    };
  }
}
```

### presentation/{{module}}.schemas.ts
```ts
import { create{{Aggregate}}RequestSchema } from '@{{project}}/contracts';
import { z } from 'zod';

export const {{command}}BodySchema = create{{Aggregate}}RequestSchema;
export const list{{Aggregate}}QuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
```

### presentation/{{aggregate}}-error.translator.ts
```ts
import type { ErrorRequestHandler } from 'express';
import { {{Aggregate}}NotFoundError, {{Aggregate}}ActionForbiddenError } from '../application/errors/{{aggregate}}.errors.js';

/** Application errors get HTTP meaning ONLY here. */
export const translate{{Aggregate}}Errors: ErrorRequestHandler = (err, _req, res, next) => {
  if (err instanceof {{Aggregate}}NotFoundError) return void res.status(404).json({ code: err.code, message: err.message });
  if (err instanceof {{Aggregate}}ActionForbiddenError) return void res.status(403).json({ code: err.code, message: err.message });
  next(err);
};
```

### presentation/{{module}}.controller.ts
```ts
import type { RequestHandler } from 'express';
import type { {{Command}} } from '../application/commands/{{command}}.js';
import type { {{Query}} } from '../application/queries/{{query}}.js';
import { asyncHandler } from '../../../shared/http/async-handler.js';
import { {{command}}BodySchema, list{{Aggregate}}QuerySchema } from './{{module}}.schemas.js';

export const make{{Aggregate}}Controllers = (deps: { {{command}}: {{Command}}; {{query}}: {{Query}} }) => ({
  create: asyncHandler(async (req, res) => {
    const body = {{command}}BodySchema.parse(req.body);
    const created = await deps.{{command}}({
      organizationId: req.auth.organizationId.toString(),
      actorId: req.auth.userId.toString(),
      actorRole: req.auth.role,
      title: body.title,
    });
    res.status(201).json(created);
  }) as RequestHandler,
  list: asyncHandler(async (req, res) => {
    const q = list{{Aggregate}}QuerySchema.parse(req.query);
    res.json(await deps.{{query}}({ organizationId: req.auth.organizationId.toString(), ...q }));
  }) as RequestHandler,
});
```

### presentation/{{module}}.routes.ts
```ts
import { Router, type RequestHandler } from 'express';
import { make{{Aggregate}}Controllers } from './{{module}}.controller.js';
import { translate{{Aggregate}}Errors } from './{{aggregate}}-error.translator.js';

export const create{{Aggregate}}Router = (deps: {
  authenticate: RequestHandler;
  controllers: ReturnType<typeof make{{Aggregate}}Controllers>;
}) => {
  const router = Router();
  router.use(deps.authenticate);
  router.post('/', deps.controllers.create);
  router.get('/', deps.controllers.list);
  router.use(translate{{Aggregate}}Errors);
  return router;
};
```

### {{module}}.module.ts
```ts
import { create{{Command}} } from './application/commands/{{command}}.js';
import { create{{Query}} } from './application/queries/{{query}}.js';
import { Mongo{{Aggregate}}WriteUnitOfWork } from './infrastructure/persistence/mongo-{{aggregate}}-write.unit-of-work.js';
import { Mongo{{Aggregate}}QueryRepository } from './infrastructure/persistence/mongo-{{aggregate}}-query.repository.js';
import { make{{Aggregate}}Controllers } from './presentation/{{module}}.controller.js';
import { create{{Aggregate}}Router } from './presentation/{{module}}.routes.js';

/** Composition root — no import-time side effects; called from server.ts. */
export const create{{Aggregate}}Module = (deps: {
  authenticate: import('express').RequestHandler;
  clock: { now(): Date };
  ids: { next(): string };
}) => {
  const {{command}} = create{{Command}}({
    unitOfWork: new Mongo{{Aggregate}}WriteUnitOfWork(), clock: deps.clock, ids: deps.ids,
  });
  const {{query}} = create{{Query}}(new Mongo{{Aggregate}}QueryRepository());
  const controllers = make{{Aggregate}}Controllers({ {{command}}, {{query}} });
  return { router: create{{Aggregate}}Router({ authenticate: deps.authenticate, controllers }) };
};
```

### contracts to add (packages/contracts/src/{{module}}.ts)
```ts
import { z } from 'zod';
export const {{aggregate}}Statuses = ['open', 'closed'] as const;
export type {{Aggregate}}Status = (typeof {{aggregate}}Statuses)[number];
export const create{{Aggregate}}RequestSchema = z.object({ title: z.string().min(1).max(200) });
export type Create{{Aggregate}}Request = z.infer<typeof create{{Aggregate}}RequestSchema>;
```

---

**Notes for the generator**
- `{{AGGREGATE}}` in error codes = SCREAMING_SNAKE of `{{aggregate}}`.
- When `backend.include.outboxPipeline`, extend the write UoW to wrap insert + outbox
  event in `session.withTransaction`, and add `application/events/{{aggregate}}.events.ts`.
- Register the router in `app.ts` and call `create{{Aggregate}}Module` in `server.ts`.
- Add a `*.itest.ts` for any concurrency/persistence-critical behavior you introduce.
