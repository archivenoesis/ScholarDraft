# Releasing ScholarDraft 1.6.0

The app version is `1.6.0` and the Git tag is `v1.6.0`. Read the [release notes](.github/releases/v1.6.0.md) before tagging.

## Check the build

Use Node.js 22.13+ or 24 with npm and Chrome. Run the following from the project root. The mirror command downloads the verified 101.3 MB ZIP used by the offline Deep test. If that file is already in `release/models/`, you can skip the download.

```sh
npm ci --legacy-peer-deps
npm run check:public
npm run engine:install
npm run lint
npm run test:platforms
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
npm run test:table-flow
npm run test:typing
npm run test:references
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
git add -- .gitattributes .github README.md RELEASE_GUIDE.md electron-builder.yml electron package.json package-lock.json engine.json scripts/install-engine.mjs scripts/check-public.mjs public/ai-check-notices.txt docs/research scripts/research scripts/test-research.mjs scripts/test-review.mjs scripts/test-deep.mjs scripts/check-report.mjs scripts/test-release.mjs scripts/test-platforms.mjs scripts/publish-platform.mjs scripts/test-authoring.mjs scripts/test-pagination.mjs scripts/test-table-flow.mjs src tsconfig.json vite.config.ts
git diff --cached --stat
git diff --cached --check
```

Check `git ls-remote origin refs/heads/main refs/tags/v1.6.0` and the published releases first. Retrying an old run rebuilds that run’s commit. Verify the tagged commit and use a new version for changes after publication.

For a new tag only, commit the reviewed files, create the app tag on that commit and push both refs together.

```sh
git commit -m "Release ScholarDraft v1.6.0"
git tag -a v1.6.0 -m "ScholarDraft v1.6.0"
git push --atomic origin main v1.6.0
```

Follow the deployment and each platform in [GitHub Actions](https://github.com/archivenoesis/ScholarDraft/actions).

- **Deploy GitHub Pages** publishes the [overview](https://archivenoesis.github.io/ScholarDraft/) and [web editor](https://archivenoesis.github.io/ScholarDraft/editor/). It serves Standard v2 on demand and tries to mirror the verified Deep ZIP. If the mirror is unavailable, the editor still supports manual ZIP import.
- [Release Windows](https://github.com/archivenoesis/ScholarDraft/actions/workflows/release-windows.yml) builds x64 installer and portable EXEs and publishes `latest.yml`.
- [Release Linux](https://github.com/archivenoesis/ScholarDraft/actions/workflows/release-linux.yml) builds the x64 AppImage, DEB and tar.gz packages and publishes `latest-linux.yml`.
- [Release macOS](https://github.com/archivenoesis/ScholarDraft/actions/workflows/release-macos.yml) builds Intel and Apple silicon DMGs and ZIPs and publishes `latest-mac.yml`.

The three workflows call `release.yml` separately. Each publish job needs only its own build. Completed jobs take turns updating the same GitHub release. The first creates a draft, uploads its files, carries forward available update feeds from earlier versions for other platforms, then publishes. Subsequent jobs upload only their own files and replace their own feed last. The [download cards](https://archivenoesis.github.io/ScholarDraft/#downloads) use the newest complete set of assets for each platform.

## Retry one platform

Open that platform’s workflow, select **Run workflow** on `main` and enter the existing tag, such as `v1.6.0`. The workflow checks out the tagged commit. For a Mac capacity issue, choose a different Mac runner in the dropdown. A completed, published platform is skipped on retry. Published installers must keep the same bytes. Use a new version for changes. Keep the current tag and release in place while other platforms finish.

Confirm the release is marked latest, the overview links to it and the editor opens. Check model installation after Pages deployment because the desktop Standard download uses the published web asset. If a job fails, fix the cause or rerun the failed job before announcing the release.

## Model versioning

Deep 1.2 uses the existing [model-deep-en-1.0.0](https://github.com/archivenoesis/ScholarDraft/releases/tag/model-deep-en-1.0.0) package. The scoring changes ship in the app. The matching offline engine assets must be available and verified before the app tag is pushed. The separate Deep model workflow is only for changes to the ZIP itself.
