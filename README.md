# RoadxSolutions — Website

Website for **RoadxSolutions**, a US truck dispatching service: dispatch
operations, load booking and carrier onboarding for owner-operators and
small fleets.

## Source layout

- `client/` — React + TypeScript frontend (`src/App.tsx`, pages, 3D truck
  hero, styles, images).
- `server-src/` — server actions and database schema.
- `drizzle/` — Drizzle SQL migrations.

## Build

```bash
bun install
bun run build
```

The source is kept as built for its hosted runtime (the `@hatch/space-sdk`
dependency is part of that runtime).
