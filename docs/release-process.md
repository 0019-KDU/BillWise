# BillWise release process

How BillWise is packaged, released and updated on customers' computers.

## How it works

```
 developer                 CircleCI (Windows)        GitHub Releases            shop PC
 ─────────                 ──────────────────        ───────────────            ───────
 npm version patch  ──►    typecheck, unit, e2e,  ►  0019-KDU/BillWise    ──►   BillWise app
 git push + tag v1.0.1     build installer           Releases → v1.0.1          checks 20 s after
                                                     (draft)                    start, then every 4 h,
                                                     · BillWise-Setup.exe       downloads quietly,
                                                     · .blockmap                "Update ready:
                           you publish the draft  ►  · latest.yml               Restart now / Later"
```

- **One public repo.** The code and the installers both live in `0019-KDU/BillWise`. Installers are attached to its **Releases**. Customers' apps read the public release files without any password or token.
- **CI runs on CircleCI** (free plan, Windows machines), configured in `.circleci/config.yml`. It uploads to GitHub Releases with a GitHub token stored in CircleCI as `GH_TOKEN`. Hosting releases on GitHub is free and does not need GitHub Actions.
- **If the repo is ever made private again,** updates stop reaching shops. The app would need a token built into every copy to read a private repo, which electron-builder advises against. Move the releases to a separate public repo first (change `repo:` under `publish` in `electron-builder.yml`).
- **Updates are checked with `latest.yml`.** It lists the newest version and the installer's SHA-512 hash. The app refuses a download whose hash doesn't match, and never installs an older version.
- **Downloads are small after the first one.** The `.blockmap` file lets the app download only the parts of the installer that changed.
- **Nothing reaches shops until you say so.** CI creates the release as a **draft**. Shops only see it after you click **Publish**.
- **One release job, built once.** A tag runs a single CircleCI job on one machine: it checks the tag matches `package.json` and is on `main`, runs the full tests, creates the draft with release notes, then builds and uploads the installer. Branch pushes run only the tests. The logic is in `scripts/ci/github-release.mjs`.
- **Release notes are written for you** from the commit messages since the previous tag: `feat:` under *New*, `fix:` under *Fixes*. `ci:`, `chore:`, `docs:`, `test:`, `style:`, `build:` and `refactor:` commits are left out because they don't change the app. Edit the notes on the draft before publishing if you want. Preview them with `node scripts/ci/github-release.mjs notes`.
- **"Source code (zip)" and "(tar.gz)"** appear on every GitHub release. GitHub adds them automatically for any tag and they cannot be turned off. Shops don't need them; the installer is the file to download. To hide them completely, releases would have to move to a separate repo that holds only installers.

## How the shop experiences an update

1. BillWise checks for updates 20 seconds after it starts, then every 4 hours. Without internet it simply tries again later.
2. A new version downloads in the background while they work.
3. A message appears: **Update ready – Version x.y.z is ready to install. Restart now / Later**.
4. **Restart now** closes BillWise, installs the update silently and opens it again. **Later** installs it the next time BillWise is closed, after the usual closing backup.
5. On first start of the new version the database is updated, with a safety copy taken first.
6. Their data in `%APPDATA%\BillWise` is never touched by the installer.

The owner can also click **Settings → About → Check for updates**.

## One-time setup

1. **Keep the GitHub repo public.** Settings → General → Danger Zone shows the visibility.
2. **Connect CircleCI to the repo.** In CircleCI → Projects → **Set Up Project** next to `BillWise` → choose "Use the `.circleci/config.yml` in my repo" (branch `main`). CircleCI then builds every push.
3. **Create a GitHub token for releases.** GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token:
   - Repository access: **Only select repositories** → `BillWise`.
   - Permissions: **Contents: Read and write**.
   - Expiry: up to 1 year. Put a reminder in your calendar to renew it.
4. **Store it in CircleCI.** CircleCI → the BillWise project → **Project Settings → Environment Variables → Add Environment Variable**: name `GH_TOKEN`, value the token. CircleCI never shows it in logs.
5. **Pass secrets only to your own builds.** Project Settings → Advanced: keep **Pass secrets to builds from forked pull requests** turned **off** (the default).
6. **(Later) Code signing.** When you have a real certificate, add `CSC_LINK` (the .pfx file as base64) and `CSC_KEY_PASSWORD` the same way. See [Code signing](#code-signing).

### Free plan usage

The free plan gives 30,000 credits a month. A Windows machine uses about 40 credits a minute, so roughly 750 build minutes a month. A normal push (tests) takes about 4 minutes; a release about 9 minutes. That is well over 100 pushes a month. If you run low, push less often or test locally with `npm test` first.

## Releasing a new version

1. Make sure the latest `main` build is green in CircleCI.
2. Raise the version. Use `patch` for fixes (1.0.0 → 1.0.1), `minor` for new features (1.0.x → 1.1.0):
   ```powershell
   npm version patch
   ```
   This changes `package.json`, commits, and creates the tag `v1.0.1`.
3. Push the commit and the tag:
   ```powershell
   git push
   git push origin v1.0.1
   ```
4. CircleCI checks the tag, runs the type check, unit tests and end-to-end test, creates the **draft** release named *BillWise x.y.z* with release notes, then builds the installer and uploads it. The build stops if the tag doesn't match the version in `package.json`. The installer files are also kept under the job's **Artifacts** tab.
5. **Test the draft.** Download `BillWise-Setup-1.0.1.exe` from the draft and install it over the previous version on a test PC. Sign in and look at the main screens.
6. **Publish.** In the repo → Releases → the draft → **Publish release**. Shops start receiving it within 4 hours, or when BillWise next starts.

### If a release is bad

- **Before publishing:** delete the draft and the tag (`git push origin :refs/tags/v1.0.1` and `git tag -d v1.0.1`). Nobody received it.
- **After publishing:** fix the problem and release a **higher** version (e.g. 1.0.2). BillWise never downgrades, so do not try to republish an older version. You can also mark the bad release as a pre-release or delete it so shops that haven't updated yet don't get it.

### Building by hand

- `npm run dist:win` builds the installer into `dist\` and never uploads anything. Use it for testing or for sending an installer by USB.
- `npm run release:win` builds and uploads the draft release, like CI. It needs `GH_TOKEN` set to a GitHub token that can write releases to `0019-KDU/BillWise`.

## Customer installation

- First install: send the customer `BillWise-Setup-x.y.z.exe` from the releases page (or on USB) and double-click it.
- Uninstalling keeps the data. To remove data too, delete `%APPDATA%\BillWise` by hand after making a backup.
- A copy installed by an older installer updates itself the same way; no reinstall is needed.

## Code signing

The installer is currently **not signed**. It works, but Windows shows "Windows protected your PC" the first time; the user clicks **More info → Run anyway**. Updates install without this warning because they run silently.

To remove the warning, buy a code-signing certificate. Never use a self-made or test certificate for customers.

- **OV certificate (Sectigo, DigiCert, SSL.com, etc.):** since 2023 these come on a hardware token or a cloud signing service, not as a .pfx file. Use the vendor's cloud signing tool with electron-builder's custom sign hook, or sign on your own PC.
- **Azure Artifact Signing (Trusted Signing):** about USD 10 a month and works from CI, but at the time of writing only organisations in certain countries can register. Check whether Sri Lanka is eligible.
- **EV certificates** no longer skip the SmartScreen warning on their own; reputation builds up as more people install the signed app.
- If your certificate does come as a .pfx file, base64-encode it into the `WIN_CSC_LINK` secret and put its password in `WIN_CSC_KEY_PASSWORD`. electron-builder signs the app, installer and uninstaller.

## Files involved

| File | Role |
|---|---|
| `electron-builder.yml` | Installer settings and the `publish` target (`0019-KDU/BillWise`, draft) |
| `.circleci/config.yml` | CircleCI: `test` job on branch pushes; one `release` job on `vX.Y.Z` tags |
| `scripts/ci/github-release.mjs` | Tag checks, release notes, creates the draft before upload |
| `src/main/updater.ts` | Checks, downloads, installs on close or on "Restart now"; logs to the BillWise log |
| `src/renderer/src/components/UpdateNotifier.tsx` | The "Update ready" message |
| `src/renderer/src/pages/settings/SettingsPage.tsx` | Settings → About → Updates |

Updates are switched off in development (`npm run dev`) and when `BILLWISE_DISABLE_UPDATES` is set.

## Sources

- CircleCI, Windows execution environment: https://circleci.com/docs/guides/execution-managed/using-windows/
- CircleCI, free plan: https://circleci.com/docs/guides/plans-pricing/plan-free
- electron-builder, Auto Update: https://www.electron.build/docs/features/auto-update
- electron-builder, Windows code signing: https://www.electron.build/docs/features/code-signing/code-signing-win
- Electron, Code signing: https://www.electronjs.org/docs/latest/tutorial/code-signing
- Electron, Updating applications: https://www.electronjs.org/docs/latest/tutorial/updates
