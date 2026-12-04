# Scoop Sort

A cozy, endless ice-cream sorting puzzle built with React, TypeScript, and Vite. No account or backend is required.

## Play on any device

Once GitHub Pages is enabled and the deployment succeeds, open **[Scoop Sort](https://xjayshah.github.io/scoop-sort/)** in a current browser on a Windows, macOS, Linux, Chromebook, Android, iPhone, or iPad device. The page adapts to touchscreens, tablets, and desktop windows. Internet access is needed for the first visit; after the app has loaded and its offline files have finished caching, it can be played without a connection.

To install it for quick access:

- **Android (Chrome):** tap the in-app **Install** chip when offered, or open Chrome’s menu and choose **Install app** / **Add to Home screen**.
- **iPhone or iPad (Safari):** tap **Share → Add to Home Screen → Add**. The share button may be in the toolbar or browser menu depending on the device.
- **Windows, macOS, Linux, or Chromebook (Chrome/Edge):** use the **Install** icon in the address bar or the browser menu’s **Install app** option when available. You can also play directly in the browser.

The browser decides whether to offer installation. Other modern browsers can still play the game even if they do not support installation. Game progress is stored on that device in the same browser or installed app; it is not synced between devices, and clearing site data removes it.

## Move your progress to any device

On **device A**, open **Main Menu → Transfer progress**. On **device B**, scan the QR code with its camera, or send the link using any messenger or email. Review the preview and confirm the import; nothing is replaced automatically. Links and QR codes carry the level, board, totals and preferences, but not undo history.

To transfer with undo history—or completely offline—open **Full code**, copy it, and paste it into **Main Menu → Transfer progress → Receive** on device B. The QR/link path needs the receiving device to have opened the app online once; the paste-code path works offline in an already available installed app. No account or transfer server is used. Your previous local progress is backed up once and can be restored from the transfer screen.

On iPhone and iPad, Safari and the home-screen app can keep separate storage. A scanned link may open Safari: if you play in the installed app, copy the code shown in the preview and paste it into the installed app instead. Clearing site data removes progress and the backup.

### Run on your own computer

Install [Node.js](https://nodejs.org/) 20.19 or newer, clone the repository, and run:

```sh
git clone https://github.com/xjayshah/scoop-sort.git
cd scoop-sort
npm install
npm run dev
```

Open the **Local** URL printed by Vite (usually `http://localhost:5173/`). To try it from another phone or tablet on the same Wi-Fi network, open Vite’s printed **Network** URL on that device and allow the connection through your computer’s firewall if prompted. The development server requires the computer to remain running; installation and reliable offline service-worker behavior require the deployed HTTPS site (or localhost for local testing).

## Develop and build

Use Node.js 20.19 or newer (Node 20 LTS is used in CI):

```sh
npm install
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
```

Development serves at `/`. The production preview serves the GitHub Pages project build at `/scoop-sort/`. The production base is derived from `GITHUB_REPOSITORY` in Actions or the `origin` Git remote; a source archive without either falls back to `scoop-sort`.

Run `npm run test:browser` for the Playwright gameplay checks and `npm run test:pwa` for PWA installation, subpath, offline and update checks. On Windows the scripts use Chrome at its usual location; set `CHROME_PATH` to override it.

## Regenerate icons

Edit `public/icon.svg`, then run `npm run generate:assets`. Commit the generated PNGs and `public/favicon.svg` with the source icon. The maskable icon includes padding so the illustration remains inside the centre safe zone.

## Deploy to GitHub Pages

In the repository's **Settings → Pages**, set **Build and deployment → Source** to **GitHub Actions**. A push to `main`, or manually running the **Deploy to GitHub Pages** workflow, builds and deploys the site. The expected address is `https://xjayshah.github.io/scoop-sort/`.

The build creates `dist/404.html` from the built `index.html`, so it contains the same hashed assets and correct subpath. It is generated rather than stored in `public/` because the hashed filenames change on every build. GitHub Pages serves this file for missing routes; Pages may retain a 404 HTTP status. The game itself does not require client-side routing.

## Offline use and updates

Visit the deployed site once while online and allow the service worker to finish installing. Afterwards the game, audio, saves and levels work offline. Google Fonts are cached if successfully fetched; system fonts are used otherwise. Updates activate in the background; the small update pill lets you reload when convenient rather than interrupting a puzzle. Updates do not remove game progress.