<p align="center">
  <img src="docs/daylo-banner.png" alt="Daylo" width="450" />
</p>

<p align="center">
  A personal activity tracker with a GitHub-style contribution calendar.<br/>
  Track daily habits, visualize progress with a heatmap, and stay on top of your goals, all locally, no account required.
</p>

<p align="center">
  <a href="https://apps.microsoft.com/detail/9NJM37WMMC5Z?mode=direct"><img src="https://get.microsoft.com/images/en-us%20dark.svg" alt="Get it from Microsoft" width="200" /></a>
  <a href="https://play.google.com/store/apps/details?id=com.dlslabs.daylo"><img src="https://play.google.com/intl/en_us/badges/static/images/badges/en_badge_web_generic.png" alt="Get it on Google Play" width="230" /></a>
</p>

<p align="center">
  <a href="#installation">Install</a> &nbsp;&middot;&nbsp;
  <a href="#features">Features</a> &nbsp;&middot;&nbsp;
  <a href="#screenshots">Screenshots</a> &nbsp;&middot;&nbsp;
  <a href="#tech-stack">Tech Stack</a>
</p>

<p align="center">
  <img src="docs/daylo-year-view.png" alt="Daylo year view" width="100%" />
</p>

## Installation

Your data stays on your device. No account, and nothing you track is ever uploaded. What the app sends, and how to turn it off, is in the [privacy policy](https://daylo.henfrydls.com/privacy/).

- **[Desktop app](#desktop-app)** (Windows, macOS, Linux): On Windows, [get it from the Microsoft Store](https://apps.microsoft.com/detail/9NJM37WMMC5Z). Otherwise download from GitHub Releases
- **[Android app](#android-app)**: [Get it on Google Play](https://play.google.com/store/apps/details?id=com.dlslabs.daylo). Otherwise download the APK from GitHub Releases (arm64 phones and tablets)
- **[Docker](#docker)**: Self-hosted via `docker compose`
- **[From source](#from-source)**: Clone and build

## Features

- **Annual heatmap view**: See your entire year at a glance with a 5-level color heatmap
- **Monthly detail view**: Drill down into any month with activity dots per day
- **Quick daily logging**: Click any day to check off completed activities
- **Activity management**: Create, edit, and delete activities with custom colors
- **Streaks and statistics**: Your current streak at the top of the screen, plus longest streak and monthly completion rate
- **Export/Import**: Back up your data as JSON or CSV, restore from backup
- **Offline-first**: All data stays on your device, works 100% offline
- **Cross-platform**: Runs as a desktop app (Windows, macOS, Linux) or in the browser

## Screenshots

<p align="center">
  <img src="docs/daylo-year-view.png" alt="Year view: the whole year as one strip of days, with each month's completion underneath, next to your activities and statistics" width="100%" />
</p>
<p align="center"><sub>Year view. See your entire year at a glance.</sub></p>

<br/>

<p align="center">
  <img src="docs/daylo-year-by-activity.png" alt="Year view by activity: one strip of days per habit, each in its own color, and all of them together at the bottom" width="100%" />
</p>
<p align="center"><sub>By activity. Each habit gets its own strip, in its own color.</sub></p>

<br/>

<p align="center">
  <img src="docs/daylo-month-view.png" alt="Month view: a calendar with a dot per activity on each day" width="100%" />
</p>
<p align="center"><sub>Month view. Drill down into any month.</sub></p>

<br/>

<p align="center">
  <img src="docs/daylo-mobile-month.png" alt="Month view on a phone, with a card for today" width="300" />
</p>
<p align="center"><sub>On a phone, the same calendar in your pocket.</sub></p>

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TypeScript, Vite 7 |
| Styling | Tailwind CSS 4 |
| State | Zustand 5 (persisted to localStorage) |
| Desktop & Android | Tauri 2 |
| Testing | Vitest + Testing Library (unit), Playwright (E2E) |
| CI/CD | GitHub Actions |

---

### Desktop App

On Windows, the easiest way is the **[Microsoft Store](https://apps.microsoft.com/detail/9NJM37WMMC5Z)**: it installs and updates Daylo with no security warning.

For everything else, download the latest release for your platform from the [Releases](../../releases) page:

| Platform | Direct download (always the latest version) |
|----------|------|
| Windows (Store) | [Microsoft Store](https://apps.microsoft.com/detail/9NJM37WMMC5Z) |
| Windows (x64) | [`Daylo-windows-x64-setup.exe`](../../releases/latest/download/Daylo-windows-x64-setup.exe) |
| Windows (ARM64) | [`Daylo-windows-arm64-setup.exe`](../../releases/latest/download/Daylo-windows-arm64-setup.exe) |
| macOS (Apple Silicon) | [`Daylo-macos-apple-silicon.dmg`](../../releases/latest/download/Daylo-macos-apple-silicon.dmg) |
| macOS (Intel) | [`Daylo-macos-intel.dmg`](../../releases/latest/download/Daylo-macos-intel.dmg) |
| Linux (Debian/Ubuntu) | [`Daylo-linux-amd64.deb`](../../releases/latest/download/Daylo-linux-amd64.deb) |
| Linux (Other) | `Daylo_<version>_amd64.AppImage` on the [Releases](../../releases/latest) page |

Every release from v1.1.1 onward ships a [`SHA256SUMS.txt`](../../releases/latest/download/SHA256SUMS.txt). To verify a download, put it next to the file you downloaded and run:

- **Linux:** `sha256sum -c SHA256SUMS.txt --ignore-missing`
- **macOS:** `shasum -a 256 -c SHA256SUMS.txt --ignore-missing`
- **Windows (PowerShell):** `Select-String -Path .\SHA256SUMS.txt -Pattern (Get-FileHash .\Daylo-windows-x64-setup.exe -Algorithm SHA256).Hash` (replace the file name with the one you downloaded). One matching line means the file is intact; no output means it is not.

Just install and open: no setup, no accounts, no internet required.

#### Updates

From version 1.4.0, Daylo tells you when a newer version is out. On Windows, on macOS and on the Linux AppImage it downloads the new version, installs it and opens itself again. The Debian package needs your administrator password to install, which Daylo does not ask anyone for, so there it points you to the [downloads page](https://daylo.henfrydls.com/#download) instead. Copies from the Microsoft Store are updated by the Store, and copies from Google Play by Play, so they say nothing at all.

You can check by hand, or stop the automatic check, from the menu under **Check for new versions**. The check asks GitHub for one small file that lists the latest release and sends nothing about you; the [privacy policy](https://daylo.henfrydls.com/privacy/) has the details.

#### About the security warning

The desktop installers are not code-signed yet, so your operating system will warn you the first time you open Daylo. **The Microsoft Store version does not: Microsoft signs it, so Windows installs it without a warning.** If you use the installer instead:

- **Windows** may block or remove the installer version. We recommend getting Daylo from the [Microsoft Store](https://apps.microsoft.com/detail/9NJM37WMMC5Z) instead.
- **macOS** will say it could not verify the app the first time. Click **Done** (not Move to Trash), then go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway** next to Daylo, then enter your password. The button appears for about an hour after your first attempt to open the app; if it's gone, try opening Daylo again first. On macOS 15 and later, right-click → Open no longer bypasses this.

On macOS, the warning means "unknown publisher", not "unsafe". Every release is built by GitHub Actions from this repository; the [Actions](../../actions) tab shows the run that produced it, and `SHA256SUMS.txt` lets you confirm the file you downloaded is the one it built.

### Android App

The easiest way is **[Google Play](https://play.google.com/store/apps/details?id=com.dlslabs.daylo)**: it installs and updates Daylo with no warning.

Daylo from Google Play and the APK below are two separate apps on your phone. Neither updates the other, and each keeps its own days: to move them from one to the other, use Export in one and Import in the other.

If you prefer the APK, download [`Daylo-android-arm64.apk`](../../releases/latest/download/Daylo-android-arm64.apk) and open it on your phone. Android will ask you to allow installs from this source the first time. Google Play Protect will then most likely block it with "App blocked to protect your device". **The big button dismisses the install; the small "Install anyway" link below it continues.** Play Protect shows this for any app whose signing key it has not seen before, which is every app installed from outside the Play Store.

- Runs on **arm64 devices**, practically every phone and tablet made since 2017. It will not install on 32-bit devices or on Android Studio emulators.
- Your data lives in the app's local storage on the device. **Use Export Data inside the app before uninstalling.** If your phone's own backup is on, Android may bring your data back when you reinstall Daylo or change phones, but that is up to your phone, so do not count on it.
- **Updating from v1.1.0:** that build was signed with a key that no longer exists, so newer versions cannot install over it. One-time step: Export Data, uninstall v1.1.0, install the current release, Import Data. Every version after v1.1.0 updates in place.

### Docker

Run Daylo as a local web service with a single command. Requires [Docker](https://docs.docker.com/get-docker/).

```bash
docker compose up -d
```

Open `http://localhost:3000` in your browser.

### From Source

Requires [Node.js](https://nodejs.org/) 20+.

```bash
git clone https://github.com/henfrydls/daylo.git
cd daylo
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

To build the desktop app from source, you also need [Rust](https://www.rust-lang.org/tools/install):

```bash
npm run tauri:build
```

The installer will be generated in `src-tauri/target/release/bundle/`.

<details>
<summary><strong>Development & Testing</strong></summary>

#### Development

```bash
npm run dev          # Start dev server (browser)
npm run tauri:dev    # Start dev server (Tauri desktop window)
npm run build        # Build for web
npm run tauri:build  # Build desktop installer
npm run lint         # Run ESLint
npm run preview      # Preview production build locally
```

#### Testing

```bash
npm test              # Unit tests (watch mode)
npm run test:ui       # Unit tests with interactive UI
npm run test:coverage # Unit tests with coverage report
npm run test:e2e      # E2E tests (Playwright)
npm run test:e2e:ui   # E2E tests with interactive UI
```

#### Turning the check-in off in a build

A build you run yourself starts with a fresh profile, which the app reads as a new
installation: the anonymous check-in turns itself on and sends one. Set
`DAYLO_DISABLE_CHECKIN` to anything, including empty, and the app behaves as it does on
the web, with no check-in, no menu entry and nothing sent. Continuous integration sets it
for the same reason.

```bash
DAYLO_DISABLE_CHECKIN=1 npm run tauri:dev
```

</details>

## Project Structure

```
src/
├── components/
│   ├── activities/    # ActivityForm, ActivityList, QuickLog
│   ├── calendar/      # YearView, MonthView, DayCell
│   ├── data/          # ExportModal, ImportModal
│   ├── stats/         # StatsPanel
│   └── ui/            # Button, Modal, Tooltip, Toast, Icons, etc.
├── hooks/             # useAppVersion, useFocusTrap
├── lib/               # colors, dates, dataExport utilities
├── store/             # Zustand stores (calendar, toast)
├── types/             # TypeScript interfaces
├── App.tsx
└── main.tsx
```

## License

[MIT](LICENSE): free for any use, including commercial.

Releases up to and including v1.1.0 were published under the PolyForm Noncommercial 1.0.0 license and remain available under those terms; everything from this change onward is MIT.
