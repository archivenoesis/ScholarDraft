# Releasing ScholarDraft 1.4.0

The app version is `1.4.0` and the Git tag is `v1.4.0`. Read the [release notes](.github/releases/v1.4.0.md) before tagging.

## Check the build

Use Node.js 22.13+ or 24 with npm and Chrome. Run the following from the project root. The mirror command downloads the verified 101.3 MB ZIP used by the offline Deep test. If that file is already in `release/models/`, you can skip the download.

```sh
npm ci --legacy-peer-deps
npm run lint
npm run test:research
npm run research:mirror
npm run build:electron
npm run test:release -- --desktop
npm run build:pages
npx vite build --base=./ --outDir dist-pages/editor
npm run test:release -- --pages
npm run build
npm run test:review
npm run test:deep
npm run test:writing
npm run test:projects
npm run test:authoring
npm run test:pagination
```

The final web build keeps `dist/` available to VS Code Live Server. To test the Windows installer locally, run `npm run desktop:win`. If a sync client locks the packaging directory, run the following in PowerShell to use a fresh temporary folder. Both commands keep publishing disabled.

```powershell
$output = Join-Path $env:TEMP ("ScholarDraft-" + [guid]::NewGuid())
npm run desktop:win -- "--config.directories.output=$output"
```

## Publish the app

Review the current branch and outstanding changes. The following commands assume the release is on `main` and all changes in the named paths belong to this release. Exclude unrelated changes. Keep generated folders, local datasets, build logs and the model ZIP out of Git.

```sh
git status --short --branch
git add -- .gitattributes .github README.md RELEASE_GUIDE.md electron-builder.yml electron package.json package-lock.json models public/ai-check-notices.txt docs/research scripts/research scripts/test-research.mjs scripts/test-review.mjs scripts/test-deep.mjs scripts/test-release.mjs src tsconfig.json vite.config.ts
git diff --cached --stat
git diff --cached --check
```

Check `git ls-remote origin refs/heads/main refs/tags/v1.4.0` and the published releases first. The initial build at `40652ef` predates PDF import and writing comparisons. Retrying an old run rebuilds that run’s commit. Verify the tagged commit and use a new version for changes after publication.

For a new tag only, commit the reviewed files, create the app tag on that commit and push both refs together.

```sh
git commit -m "Release ScholarDraft v1.4.0"
git tag -a v1.4.0 -m "ScholarDraft v1.4.0"
git push --atomic origin main v1.4.0
```

Follow both runs in [GitHub Actions](https://github.com/archivenoesis/ScholarDraft/actions).

- **Deploy GitHub Pages** publishes the [overview](https://archivenoesis.github.io/ScholarDraft/) and [web editor](https://archivenoesis.github.io/ScholarDraft/editor/). It serves Standard v2 on demand and tries to mirror the verified Deep ZIP. If the mirror is unavailable, the editor still supports manual ZIP import.
- **Build & Release Desktop App** builds Windows x64 installer and portable EXEs, macOS Intel and Apple silicon DMG and ZIP files, and Linux x64 AppImage, DEB and tar.gz files. After all three jobs pass, the workflow publishes the installers, update metadata and release notes to [v1.4.0](https://github.com/archivenoesis/ScholarDraft/releases/tag/v1.4.0).

Both Mac architectures build on `macos-15-intel` to avoid the Apple silicon runner queue. Verify both DMGs and both ZIPs on the release page.

Confirm the release is marked latest, the overview links to it and the editor opens. Check model installation after Pages deployment because the desktop Standard download uses the published web asset. If a job fails, fix the cause or rerun the failed job before announcing the release.

## Model versioning

Deep 1.2 uses the existing [model-deep-en-1.0.0](https://github.com/archivenoesis/ScholarDraft/releases/tag/model-deep-en-1.0.0) package. The scoring changes ship in the app. No model upload or model tag is needed for 1.4.0. The separate model workflow is for a future change to the ZIP itself.
