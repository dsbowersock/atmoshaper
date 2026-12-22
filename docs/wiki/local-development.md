# Local Development

## Requirements

- Node.js `24.x`
- npm
- FFmpeg with `libopus` for the synthetic native audio browser test (used by
  `npm run test` and `npm run test:native-website-browser`). Install it on PATH
  or set `ATMOSHAPER_TEST_FFMPEG` to its executable path.
- Neon Postgres when account, Prisma, calendar, anatomy publishing, or billing persistence flows are exercised

## Setup

```bash
npm install
cp .env.example .env.local
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

Open `http://localhost:3000`.

Anonymous use should work for Chimer, Anatomime, SOAP notes, intake forms, client journals, and ROM tools.

## Useful Commands

```bash
npm run prisma:validate
npm run lint
npm run typecheck
npm run test
npm run build
```

For a full local beta check on a memory-constrained machine, use
`npm run test:beta`. It runs the same test files with at most two files active
at once. Native browser and Windows process-lifecycle fixtures retain their
existing assertions and deadlines. On the November 17 machine, the default
parallel run encountered failures with about 400 MB of free memory; its failing
Calendar and commerce groups subsequently passed in isolation. Keep lint,
typecheck and builds separate from this full run to reduce memory contention.

Seed anatomy content from the local fallback data:

```bash
npm run anatomy:seed
```

Grant admin access to emails listed in `ADMIN_EMAILS`:

```bash
npm run admin:grant
```

Grant admin access to specific emails:

```bash
npm run admin:grant -- you@example.com
```
