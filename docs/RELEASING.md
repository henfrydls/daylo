# Releasing a New Version

## How Versioning Works

The app version lives in **one source of truth**: `package.json`.

- `src-tauri/tauri.conf.json` reads from `package.json` automatically (`"version": "../package.json"`)
- `src-tauri/Cargo.toml` is synced via `scripts/sync-version.js` during the bump

## Release Workflow

### 1. Gather the changelog

```bash
node scripts/collect-changelog.js 1.3.0 --dry-run   # print what it would do
node scripts/collect-changelog.js 1.3.0             # do it
```

Joins the fragments in `changelog.d/` into a new section of `CHANGELOG.md`, in the order
their pull requests landed, and empties the directory. `--dry-run` prints the section it
would write and the files it would remove, and writes nothing: worth doing first, because
the real run is the one thing in this procedure that cannot be undone except through git,
and a fragment written minutes ago is not in git yet.

It refuses a version that does not look like one, which includes a flag. That rule exists
because `--help`, which this script does not have, was once taken as the version and wrote
a section called `## --help`. It refuses to run with no fragments
or with a version the changelog already has, so a release cannot quietly ship with nothing
written about it.

See `changelog.d/README.md` for what belongs in a fragment. Anything that arrived before
this was introduced is already written straight into `CHANGELOG.md`; leave it there.

### 1b. Write the one line the update dialog shows

`changelog.d/RELEASE-NOTE.md`, one line, at most 200 characters. For most people it will be
the only thing they ever read about the release. Since 1.6.3 Daylo shows it itself, so
everybody sees it, whichever store or package they updated from:

- **After updating, once.** On the first launch of the new version, a card under the header
  says "Daylo is now 1.6.3." On a wide screen the note follows in the same line; on a phone
  the card says "What's new" and the note opens in the card when that is pressed. It does
  not come up on a new installation, nor before the first activity exists.
- **In Settings, always.** About has a row, "What's new in 1.6.3", with the note under it.
  It opens `CHANGELOG.md` on GitHub.

The note is read at build time (`scripts/release-for-build.js`), so the build tagged is the
note shown. Write it for somebody who already has the new version, not for somebody
deciding whether to update: "Daylo is now 1.6.3." comes before it.

**A version that ships in silence** (as 1.5.4 and 1.5.5 did, for Play alone) says nothing
after the update. Put its number in `changelog.d/SILENT`, one line, in the version pull
request:

```bash
echo 1.5.4 > changelog.d/SILENT   # "v1.5.4" works too
```

Only the version it names is silent. A `SILENT` left behind from an older release does
nothing to the next one, so there is nothing to remember to delete. The row in Settings is
there either way: nobody is interrupted by a row.

**A version in silence can carry the last news**, for whoever jumped over the version they
are of. Somebody who goes from 1.6.5 straight to a silent 1.6.7 never saw what 1.6.6
brought. `changelog.d/NEWS-OF` names that version on its first line, and its note follows:

```bash
{ echo 1.6.6; git show v1.6.6:changelog.d/RELEASE-NOTE.md; } > changelog.d/NEWS-OF
```

Then the pill, its sheet and the marks New in Settings are 1.6.6's, and say so, with
1.6.6's part of the changelog. Whoever comes from before 1.6.6 sees them; whoever comes
from 1.6.6 sees nothing, and a pill 1.6.6 left in the header closes. A new installation
sees nothing. The folder of scenes keeps `1.6.6.tsx` and only it. The row in Settings stays
this version's, with this version's note.

`NEWS-OF` is read only in a version in silence. The next version with news of its own
fails the check of the scenes until it is deleted, so that it says its own.

It is written by hand rather than taken from `changelog.d/`, and that is not laziness. The
fragments are written to be read on a page: each spends its best sentences on _why_
something changed, which is what makes a changelog worth reading and the first thing that
does not fit in a small box. Measured for 1.4.0: those fragments came to 1379 characters
over three paragraphs, about thirty-four lines on a phone, and two of the three described
the same change from different angles.

The publication refuses three things, so none of them can be forgotten: a note that is
missing or empty, one over 200 characters, and one **word for word the same as the
previous version's**. That last one is the reason this is checked at all: a stale note
publishes cleanly, looks cared for, and tells people about a release they already have.

### 2. Bump the version, in a pull request

```bash
npm version patch --no-git-tag-version   # 1.0.0 → 1.0.1 (bug fixes)
npm version minor --no-git-tag-version   # 1.0.0 → 1.1.0 (new features)
npm version major --no-git-tag-version   # 1.0.0 → 2.0.0 (breaking changes)
```

That writes the version into `package.json` and `package-lock.json`, and the `version`
script runs `scripts/sync-version.js`, which writes it into `src-tauri/Cargo.toml` and
`src-tauri/Cargo.lock`.

**The flag is not optional here.** Without it, `npm version` also makes a commit and a git
tag on the spot, and the next `git push --follow-tags` sends that tag, which starts the
release build from a branch nobody has reviewed. The tag belongs after the merge, not
before it.

Then add the release to `packaging/flathub/io.github.henfrydls.daylo.metainfo.xml`, dated
the day the tag will be made, and open the bump as its own pull request. If the tag slips
to another day, move the date with it.

### 3. Tag, once the bump is on main

The tag is the owner's to make, on the merge commit. It publishes a **prerelease**, which
nobody is offered yet (step 5 hands it to everybody):

```bash
git tag v1.3.0
git push origin v1.3.0
```

### 4. CI builds and publishes

GitHub Actions (`.github/workflows/release.yml`) automatically:

- Builds for Windows (x64, ARM64), macOS (Intel, Apple Silicon), and Linux (x64)
- Creates a GitHub Release, always as a prerelease, with all installers attached
- Signs the updater artifacts and, once every platform has finished, writes the one
  `latest.json` the updater reads
- Asks the addresses the app actually reads whether they give back what they should: the
  tag's own `latest.json` says this version, and `/releases/latest` still gives back the
  version before

Nothing on this page has to be remembered for the updater to be correct: each of those is
a step that fails the publication rather than a note somebody checks. What is worth knowing
is what each failure means.

**"No signature for: …"** means a platform did not finish, or its artifact is not named
the way the manifest expects. Publishing without it would leave that platform's people never
offered an update again, with nothing going red, which is why it stops instead.

**"The tag vX and package.json's Y are not the same number"** stops the tag before anything
is built. **"… was signed for X, and the manifest says Y"** or **"… names no version"** stops
the manifest after the builds. Both are the same question: `tauri build` signs every
artifact for the version in `package.json`, the manifest announces the tag's, and since the
updater 2.14 (Daylo 1.6.9) an installed copy refuses an update whose two numbers differ.
Delete the tag, make the two agree, and tag again.

**"The release note is …"**: see step 1b.

**"/releases/latest already gives back X while the release is still a prerelease"** means
somebody marked it latest by hand, or it was created as a full release: every installed copy
is being offered it now.

**"/releases/latest/download/latest.json says X and this release is Y"** comes from step 5,
after promoting. It means the manifest was not replaced, or this is not the
release GitHub considers latest. `/releases/latest` skips prereleases and is also whatever
has been marked latest, which can be moved by hand, so this asks the question that covers
both: does the address the app reads give back what was just published?

### 4b. Try the installers, and send the Windows exe to Microsoft

Nothing is offered to anybody yet, and the files that will be are already on the release
page. This is the time to install them: Linux and Windows, then the phone, then the Mac.

Microsoft Defender has quarantined `Daylo.exe` after an update before, and its verdict is
per file: a "not malware" for one version does not carry over to the next. Windows is linked
with `/Brepro`, which keeps the build time and a random id out of the file, so the test build
of the tagged commit makes the same `Daylo.exe` as the release: measured on 2026-12-28, for
x64 and arm64, and `test-build.yml` refuses to run if the two workflows stop linking alike.
The exe can therefore be sent from a test build before the tag, and compared with the
release's afterwards.

Send the exe as the installer puts it on disk, not the installer, and not the one in
`src-tauri/target/<target>/release/`: the bundler writes the kind of package into the exe it
packs, so that one is a different file. For both architectures, from the release:

```bash
gh release download v1.3.0 --pattern 'Daylo_*-setup.exe' --dir submit
7z x -osubmit/x64 submit/Daylo_1.3.0_x64-setup.exe Daylo.exe
7z x -osubmit/arm64 submit/Daylo_1.3.0_arm64-setup.exe Daylo.exe
```

Submit `submit/x64/Daylo.exe` and `submit/arm64/Daylo.exe` at
<https://www.microsoft.com/en-us/wdsi/filesubmission> as a software developer, saying it is
an incorrectly detected file. The answer for 1.6.4 came in less than a day.

Or from the test build of the commit that will be tagged, before tagging: download its
`daylo-windows-x64-<sha>` and `daylo-windows-arm64-<sha>` artifacts and run the same `7z x`
on the setup exe in each. After the tag, `sha256sum` both and check they match the
release's; if they do not, send the release's.

### 5. Promote it

Once the installers have been tried and Microsoft has answered:

```bash
gh workflow run promote.yml -f tag=v1.3.0
```

`.github/workflows/promote.yml` checks the prerelease first and refuses, without changing
anything, if it is a draft or already published, if `/releases/latest` already gives back
this version or a newer one (or cannot be read), if any copy the landing page links to is
missing, if its `latest.json` is not this version's or sends a platform to a file it does
not carry, or if `SHA256SUMS.txt` no longer matches the files. It says which platforms
installed copies will be offered, with a warning for any left out of `latest.json`. Then it
marks the release latest and checks from the outside that
`/releases/latest/download/latest.json` gives back the new version and every landing link
leads to this release. The run's summary repeats which platforms are offered.

Until this runs, nothing goes red: nobody is offered the version, and that looks exactly
like a release nobody needed. Promoting is the step that is easy to forget.

After promoting, do not re-run the release workflow's "Updater manifest" job. It refuses the
release note as a leftover, because the note it compares against is now this release's own,
and that refusal is kept on purpose: passing would mean writing `latest.json` again with every
platform, undoing a platform left out by hand.

Nor run the whole release workflow again on a published tag: it would upload every installer
and signature again while `latest.json` kept the old signatures, and installed copies would
reject the update. Its first job stops it (`node scripts/release-state.js rebuild <tag>`),
before anything is made or uploaded. While the release is still a prerelease, running it
again is how a failed attempt is retried, and that still works. Re-running a single build
job after promoting is not stopped by that check, because it does not run again: do not.

### If Microsoft takes days: promote without Windows

Linux, macOS and Android do not have to wait for Windows. While the release is still a
prerelease, take the two Windows entries out of its `latest.json`, then run release-summary
again so `SHA256SUMS.txt` describes the new file:

```bash
TAG=v1.3.0
gh release download "$TAG" --pattern latest.json --dir hold
jq 'del(.platforms["windows-x86_64"], .platforms["windows-aarch64"])' hold/latest.json > latest.json
gh release upload "$TAG" latest.json --clobber
RUN=$(gh run list --workflow release.yml --branch "$TAG" --limit 1 --json databaseId -q '.[0].databaseId')
JOB=$(gh run view "$RUN" --json jobs -q '.jobs[] | select(.name == "release-summary") | .databaseId')
gh run rerun --job "$JOB"
```

The files behind the download addresses can take a minute to catch up with an upload; the
checks in step 5 ask again for about a minute before they give up. Then promote as in step 5:
it accepts a manifest with platforms left out, and warns which ones. A copy installed
from the Windows installer then finds no entry for itself, which the updater reports as an
error: nothing is shown when it checks on its own, and "Could not check just now." when
somebody presses Check for updates.

When Microsoft answers, put the entries back from the signatures already on the release, and
run release-summary again the same way:

```bash
V=${TAG#v}
BASE="https://github.com/henfrydls/daylo/releases/download/$TAG"
gh release download "$TAG" --pattern latest.json --dir back --clobber
jq --arg x64 "$(gh release download "$TAG" --pattern "Daylo_${V}_x64-setup.exe.sig" --output -)" \
   --arg arm "$(gh release download "$TAG" --pattern "Daylo_${V}_arm64-setup.exe.sig" --output -)" \
   --arg base "$BASE" --arg v "$V" \
   '.platforms["windows-x86_64"] = {signature: $x64, url: "\($base)/Daylo_\($v)_x64-setup.exe"}
    | .platforms["windows-aarch64"] = {signature: $arm, url: "\($base)/Daylo_\($v)_arm64-setup.exe"}' \
   back/latest.json > latest.json
gh release upload "$TAG" latest.json --clobber
gh run rerun --job "$JOB"
```

Neither touches the installers or their signatures, so nothing has to be built again. What
the manifest does not cover: the landing page's Windows button leads to the new installer
from the moment the release is promoted.

### What a prerelease does not hold back

- **Snap**: the snap job pushes to the `edge` channel on every tag. `stable` is promoted by
  hand in the Snap Store, as before.
- **Microsoft Store**: the MSIX is built by `.github/workflows/msix.yml`, which builds its
  own `Daylo.exe`. That is a different file from the one on the release, with its own hash
  and its own Defender verdict.
- **winget and Flathub**: both are updated by hand, and both wait until the release has been
  promoted. Their manifests point at files on the release, and a winget or Flathub user would
  otherwise get a version the app itself is not offering yet.

### The signing key

The updater refuses any download not signed by the key whose public half is in
`src-tauri/tauri.conf.json`. The private half is in the repository's secrets as
`TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, and a copy is on the
USB stick beside the Android keystore.

**If that key is lost, every installed copy of Daylo stops being updatable, for good.** The
public half is inside each one, so nothing else can sign something they will accept, and
the only way out is asking every person to reinstall by hand. Regenerating it has exactly
the same effect as losing it.

To check that the secret still signs, on the day it is set, the day it is rotated, and any
day there is doubt, run the **"Does the signing secret sign?"** workflow by hand. It takes
about a minute, publishes nothing, and prints nothing of the key. It exists because whoever
sets the secret has only checked that _their file_ signs: between that file and the secret
there is a `gh secret set` that can add a stray byte, and that byte fails with a message
about base64 that names nothing.

## Adding a Tauri plugin on Android

Nothing to do, but two things to know, because both of them only bite on a phone.

**The keep rule already covers you.** `src-tauri/gen/android/app/proguard-rules.pro` keeps
`app.tauri.**` with its members. Every plugin's argument and model classes are built by
Jackson through reflection in `Invoke.parseArgs`, R8 cannot see a reflective call, and the
release build minifies. Without that rule R8 strips the constructors it believes unused and
leaves the class names, and the plugin fails at runtime with

```
Cannot construct instance of `app.tauri.…` (no Creators, like default constructor, exist)
```

naming a class it can see but cannot build. That is what silenced the daily reminder for a
day. No plugin ships rules of its own: `tauri-plugin-notification` 2.3.3 declares
`consumerProguardFiles("consumer-rules.pro")` without shipping the file, and 2.4.0 ships it
empty.

**Test it on a release build, never a debug one.** `isMinifyEnabled` is `false` for debug,
so a debug APK cannot reproduce any of this: it will work, and send you looking for a
difference that is not there. Use the `build-installers` label, and check what the phone
actually did rather than what the app says it did:

```bash
adb shell dumpsys alarm | grep -B2 -A6 TimedNotificationPublisher   # for a scheduled one
adb shell dumpsys notification --noredact | grep -A5 com.daylo.app  # once it has fired
```

If something fails, the message has to reach the screen to be read at all. See below.

## Reading logs off a phone

Tauri, wry and the plugins gate every log line behind `BuildConfig.DEBUG`, `Logger.error`
included. On a release APK nothing they write reaches logcat: not a plugin's own messages,
not a `console.error` from the app. A release build's only channel out of the device is the
screen.

When that is not enough, the `build-debug-apk` label on a pull request (or the
`debug_apk` input on a manual run) builds the same code in debug and signs it with the
release key. It installs over an existing Daylo without uninstalling, so nobody loses their
data, and everything speaks: the plugins, the console, and `chrome://inspect` over USB.

That artifact is named with DEBUG in it and is never published. It is slower, larger, and
debuggable by any process on the phone.

## Verifying the Version

The app displays its version in the menu. In development:

- Web mode: reads `__APP_VERSION__` injected by Vite from `package.json`
- Desktop mode: reads from Tauri API (which reads `tauri.conf.json` → `package.json`)

## Local Build

To build a local installer without creating a release:

```bash
npm run tauri:build
```

Installers are generated in `src-tauri/target/release/bundle/`.
