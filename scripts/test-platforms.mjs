import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createRequire } from 'node:module';
import yaml from 'js-yaml';
import platforms from '../electron/desktop-assets.json' with { type: 'json' };
import { desktopDownloads } from '../src/landing/releases.ts';
import { publishPlatform } from './publish-platform.mjs';

const { GitHubProvider } = createRequire(import.meta.url)('electron-updater/out/providers/GitHubProvider');
const tag = 'v1.4.0';
const old = 'v1.3.8';
const all = Object.keys(platforms);
const assets = (os, version) => {
  const { files, feed } = platforms[os];
  const content = new Map(Object.values(files).map(([name]) => [name, Buffer.from(name + version)]));
  const list = [...content].map(([url, data]) => ({
    url, size: data.length, sha512: createHash('sha512').update(data).digest('base64'),
  }));
  content.set(feed, Buffer.from(yaml.dump({ version: version.slice(1), files: list, path: list[0].url })));
  return content;
};
function fakeGitHub() {
  const history = { tag_name: old, assets: [] };
  const current = { tag_name: tag, id: 42, draft: true, assets: [] };
  const releases = [history, { tag_name: 'model-deep-en-1.0.0', assets: [], prerelease: true }];
  const stored = (name, bytes) => ({ name, bytes, size: bytes.length, state: 'uploaded' });
  for (const os of all) {
    for (const [name, bytes] of assets(os, old)) history.assets.push(stored(name, bytes));
  }
  return {
    current, uploads: [],
    list: () => releases,
    read: asset => asset.bytes.toString(),
    create(name) {
      assert.equal(name, tag);
      assert.ok(!releases.includes(current));
      releases.push(current);
      return current;
    },
    upload(name, paths) {
      assert.equal(name, tag);
      for (const path of paths) {
        const file = basename(path);
        if (this.fail === file) throw Error('Interrupted upload');
        this.uploads.push(file);
        current.assets = current.assets.filter(a => a.name !== file);
        current.assets.push(stored(file, readFileSync(path)));
      }
    },
    publish(id) {
      assert.equal(id, current.id);
      assert.ok(current.draft);
      current.draft = false;
    },
  };
}
function build(t, platform) {
  const dir = mkdtempSync(join(tmpdir(), 'scholardraft-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, data] of assets(platform, tag)) writeFileSync(join(dir, name), data);
  return { tag, platform, dir };
}

for (const first of all) test(first + ' can ship first and retain other updater feeds', t => {
  const github = fakeGitHub();
  publishPlatform(build(t, first), github);
  assert.equal(github.current.draft, false);
  const order = [first, ...all.filter(id => id !== first)];
  const shipped = new Set([first]);
  for (const id of order) {
    if (id !== first) {
      github.uploads.length = 0;
      publishPlatform(build(t, id), github);
      assert.deepEqual(github.uploads.sort(), [...assets(id, tag).keys()].sort());
      shipped.add(id);
    }
    const { versions } = desktopDownloads(github.list());
    for (const os of all) {
      const expected = shipped.has(os) ? tag : old;
      assert.equal(versions[os], expected);
      const data = yaml.load(github.read(github.current.assets.find(a => a.name === platforms[os].feed)));
      assert.equal('v' + data.version, expected);
      const provider = new GitHubProvider({ owner: 'archivenoesis', repo: 'ScholarDraft' }, {}, { platform: 'linux' });
      for (const file of provider.resolveFiles({ tag, ...data })) {
        assert.equal(file.url.pathname, '/archivenoesis/ScholarDraft/releases/download/' + expected + '/' + basename(file.info.url));
      }
    }
    github.uploads.length = 0;
    publishPlatform(build(t, id), github);
    assert.deepEqual(github.uploads, []);
  }
});

test('interruption during a second build preserves existing files and its old feed until retry', t => {
  const github = fakeGitHub();
  publishPlatform(build(t, 'windows'), github);
  const first = github.current.assets.filter(a => a.name.includes('Windows') || a.name === 'latest.yml');
  github.fail = 'ScholarDraft-Linux-x86_64.AppImage';
  assert.throws(() => publishPlatform(build(t, 'linux'), github), /Interrupted/);
  assert.deepEqual(desktopDownloads(github.list()).versions, { windows: tag, linux: old, macos: old });
  github.fail = null;
  publishPlatform(build(t, 'linux'), github);
  assert.deepEqual(desktopDownloads(github.list()).versions, { windows: tag, linux: tag, macos: old });
  for (const asset of first) assert.ok(github.current.assets.includes(asset));
});

test('wrong OS, bad checksums and older tags cannot alter a published release', t => {
  const github = fakeGitHub();
  const files = build(t, 'windows');
  assert.throws(() => publishPlatform({ ...files, platform: 'macos' }, github), /Unexpected artifact/);
  const path = join(files.dir, 'ScholarDraft-Windows-x64.exe');
  writeFileSync(path, Buffer.alloc(readFileSync(path).length));
  assert.throws(() => publishPlatform(files, github), /Checksum/);
  github.list().push({ tag_name: 'v1.5.0', assets: [] });
  assert.throws(() => publishPlatform(build(t, 'windows'), github), /newer release/);
  assert.deepEqual(github.uploads, []);
});

test('each platform has a separate tag and manual workflow with an isolated build', () => {
  const workflow = name => yaml.load(readFileSync('.github/workflows/' + name + '.yml', 'utf8'));
  for (const id of all) {
    const entry = workflow('release-' + id);
    assert.deepEqual(entry.on.push.tags, ['v*']);
    assert.ok(entry.on.workflow_dispatch.inputs.tag_name.required);
    assert.equal(entry.jobs.release.with.platform, id);
    assert.equal(entry.jobs.release.uses, './.github/workflows/release.yml');
  }
  const { jobs } = workflow('release');
  assert.equal(jobs.build.strategy, undefined);
  assert.equal(jobs.publish.needs, 'build');
  assert.equal(jobs.publish.concurrency.queue, 'max');
});
