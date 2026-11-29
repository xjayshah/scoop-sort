# Scoop Sort

A cozy, endless ice-cream sorting puzzle built with React, TypeScript, and Vite.

```sh
npm install
npm run dev
```

Run `npm test` for the game-engine tests and `npm run build` for a production build. Serve the build with `npm run preview`. `npm run test:browser` uses Playwright with Chrome to exercise gameplay and an offline reload; on Windows it defaults to the usual Chrome path, or set `CHROME_PATH` to your Chrome executable.

The production app caches its own files for offline use after the first online visit. Google Fonts are optional: system fonts are used when unavailable. Game progress is stored locally in your browser; clearing site data removes it.