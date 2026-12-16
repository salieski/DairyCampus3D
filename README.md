# Dairy Campus 3D

Use Node.js 22+ and run `npm ci`, then `npm run dev`. Run `npm test` for the feed placement checks.

`npm run build` creates the static site in `dist/` for hosting at `/dcdt/`. Serve that directory with a static server or deploy it to the existing Vercel project dcdt-game. The public route is https://www.ftn.one/dcdt.

The public directory contains optimized runtime assets. Keep modeling originals, optimizer caches and generated bundles outside Git.
