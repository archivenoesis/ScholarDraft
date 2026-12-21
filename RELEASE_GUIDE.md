# Publishing ScholarDraft Desktop

The browser and desktop releases are separate. A push to main deploys the website and browser editor. AI Check is built only for desktop. An app version tag starts native installer jobs. The public repository tracks the two input checksums in `engine.json` and the checksum of the integrated desktop build in `desktop-build.json`. Neither file supplies a model.

## Browser only

From the editor directory, use Node 24 and npm. For a clean checkout run `npm ci --legacy-peer-deps`. These commands work without the private engine.

```powershell
npm run build
npm run test:web
npm run build:pages
npx vite build --base=./ --outDir dist-pages/editor
npm run test:release -- --pages
```

Review the changes and push to main. Check the Pages deployment and open the [web editor](https://archivenoesis.github.io/ScholarDraft/editor/). AI Check should direct users to Desktop. Never deploy the repository root or any desktop output to a static web host.

## Prepare an official desktop update

1. Work on a trusted checkout. Pick a new unused app version. Run `npm version minor --no-git-tag-version` for a feature release or `npm version patch --no-git-tag-version` for a fix. The command updates the package and lockfile. Write release notes in `.github/releases/vX.Y.Z.md` and update the three manual workflow defaults.
2. Obtain the verified private desktop build. For an editor-only update, reuse the same approved pair and the current engine.json. For a new engine, first test it in the private development project. Copy only its checksum manifest into the editor's engine.json. The maintainer's private guide covers compilation and testing.
3. Set the local path in PowerShell and run the following in the editor directory. The installer verifies hashes and places the two distribution inputs in ignored paths. The Standard model is included in the application. Deep and Hybrid continue to use the optional [Deep package](docs/research/model-release.md).

```powershell
$env:SCHOLARDRAFT_ENGINE_DIR = 'C:\path\to\verified\build'
npm run engine:install
npm run lint
npm run desktop:prepare
npm run test:research
npm run test:review
npm run test:platforms
node scripts/desktop-bundle.mjs verify
```

For the offline neural suite, place the verified Deep ZIP in `release/models` and run `npm run test:deep`. Test the desktop interface with `npm run desktop:dev`. Run the browser checks as well. Verify that nothing private is staged with `git diff --cached --stat` and `npm run check:public`.

4. Review and commit the source changes, release notes, version files and both checksum manifests. Never add a model, deployment archive, source map or generated code to Git. Push main. The working tree must be clean. The tested archive must still be in the ignored build directory. If the app source changes, prepare and test it again.
5. With GitHub CLI signed in to a maintainer account or a write-authorized GH_TOKEN, stage the complete desktop renderer. Use the same computer as the preparation step. The script writes a temporary unpublished packaging draft in the editor repository, then downloads and verifies it. The draft is visible to repository writers. **Never publish that draft.** No standalone AI package is required.

```powershell
npm run desktop:stage
if ($LASTEXITCODE) { throw 'Staging failed' }
$tag = 'v' + (Get-Content package.json -Raw | ConvertFrom-Json).version
git tag $tag
if ($LASTEXITCODE) { throw 'Tag already exists or was not created' }
git push origin $tag
```

### Keeping private build inputs outside the public checkout

You can build the renderer in a private working directory with identical editor sources, lockfile and checksums. Run the engine installation, desktop build and desktop tests there. In the public checkout, run `npm run check:public`, set `SCHOLARDRAFT_DESKTOP_BUILD` to that private working directory, then run `node scripts/desktop-bundle.mjs prepare` and `node scripts/desktop-bundle.mjs verify`. Keep the variable set for staging. The archive and renderer stay in that directory. The public checkout records only their checksums. The staging command still verifies the packed renderer against the committed manifest before upload.

## Confirm publication and clean up

Follow [Actions](https://github.com/archivenoesis/ScholarDraft/actions). Each native job verifies the staged application against the app tag and digest, builds installers and publishes its own platform files. The first completed job creates the public version. Other platforms keep their previous feeds until their builds finish. The overview picks the newest complete download set per platform.

Check all three installers and update feeds on the [release page](https://github.com/archivenoesis/ScholarDraft/releases/latest). To retry one platform, run that workflow against the same tag while its staging draft exists. Keep the tag fixed. Use a new version for changed content. After all three jobs succeed, run `npm run desktop:finish`. This checks for the complete public installer set and removes only this version's temporary packaging draft. Retain the verified build privately for future use.

A desktop package can be inspected by its recipients. No publishing method can make offline code secret. Keep training data and development sources private.
