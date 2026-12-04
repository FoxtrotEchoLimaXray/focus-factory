# Focus Factory

A Pomodoro study timer combined with a small factory-building idle game. Completed focus
sessions (and Drills, which only run while you focus) are the only source of resources, and
focus also charges the battery that powers the factory while you're away. The factory can only
be changed (build, research, expand land) during the break after a completed focus session.

## Commands

| Command             | What it does                                       |
| ------------------- | -------------------------------------------------- |
| `npm run dev`       | Dev server with hot reload                         |
| `npm test`          | Unit tests (Vitest)                                |
| `npm run lint`      | ESLint                                             |
| `npm run format`    | Prettier (also formats `.svelte`)                  |
| `npm run typecheck` | `tsc` + `svelte-check`                             |
| `npm run build`     | Type-check, then production build into `dist/`     |
| `npm run preview`   | Serve `dist/` locally (service worker active here) |
| `npm run icons`     | Regenerate the placeholder PNG icons               |

In dev builds the browser console has `game` and `dev.skip(minutes)`, which moves the game
clock forward (e.g. `dev.skip(25)` finishes a running focus session, `dev.skip(600)` lets the
battery run down while you're "away", `dev.skip(1440)` jumps a day for streaks).

## Deploying and installing

`dist/` is a static site with relative paths, so it works from any folder on any static host
(GitHub Pages, Netlify, an S3 bucket...). Installing as an app needs **HTTPS** (or
`localhost`).

**GitHub Pages:** `.github/workflows/deploy.yml` lints, tests, builds and publishes on every
push to `main`. Enable it once under the repository's Settings → Pages → Source: "GitHub
Actions". The app is then at `https://<user>.github.io/<repo>/`.

- **Android / desktop Chrome or Edge:** open the site, then use "Install app" in the menu or
  address bar.
- **iPhone / iPad (Safari):** Share → "Add to Home Screen".

After the first visit the app works fully offline. A new version downloads in the background
and takes over the next time the app is opened.

## Layout

```
src/sim/     game rules and state: plain TypeScript, no rendering (enforced by ESLint)
src/save/    versioned save format, migrations, storage adapter
src/app/     Game controller (1 Hz tick), tap handling, autosave, SW registration
src/render/  PixiJS factory view (reads state only)
src/ui/      Svelte panels
src/audio/   placeholder sound effects (synthesized) played with Howler
build/       Vite plugin that generates the service worker
scripts/     icon generator
```

Placeholder art, icons and sounds are generated from code and meant to be replaced.
