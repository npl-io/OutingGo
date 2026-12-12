# Contributing to OutingGo

## Workflow

1. `main` is protected. Never push to it directly.
2. Create a branch from an up-to-date `main`: `git switch main && git pull && git switch -c feat/<short-name>`.
   Prefixes: `feat/`, `fix/`, `docs/`, `test/`, `ci/`, `chore/`.
3. Keep each branch small and focused on one task.
4. Run the checks locally before pushing (see below).
5. Push and open a pull request into `main`. Describe what changed and how you tested it.
6. A pull request can be merged only when the CI checks (backend and frontend jobs) pass and the project lead has reviewed it.

## Commit messages

Use `type(scope): message` in the imperative mood, for example:

```
feat(meetup): show members' pins and routes in distinct colours
fix(auth): return 401 for deactivated users
docs(readme): add screenshots
test(venues): cover midnight-crossing opening hours
```

Types: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `ci`, `chore`. Never commit `.env` files or secrets.

## Local checks

```bash
npm --prefix backend run lint
npm --prefix backend run typecheck
npm --prefix backend test
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix frontend test
```

Backend integration tests need the `outinggo_test` database described in the README. Use Node 22.

## Code style

- TypeScript strict mode; no `any`.
- Backend layering: routes → middlewares → controllers → services → repositories. SQL only in repositories and always parameterised.
- Validate every request body, query and parameter with a Zod schema.
- Return errors through `AppError` with a stable code; document new codes in `docs/API.md`.
- Add or update tests with every behaviour change and keep `database/schema.sql` idempotent.

## Database changes

Edit `database/schema.sql` using `IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` so it can be re-applied. Apply it to production (Neon) before deploying code that needs it.

## AI-assisted work

If an AI tool produced or changed code, review every line, run the tests, and add an entry to `docs/AI_LOG.md` (tool, task, what you checked or changed).
