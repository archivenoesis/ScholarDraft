import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import yaml from 'js-yaml';
import platforms from '../electron/desktop-assets.json' with { type: 'json' };

const stable = /^v\d+\.\d+\.\d+$/;
const complete = (platform, names) => Object.values(platform.files).every(group => group.some(n => names.has(n)));
const uploaded = release => new Map(release.assets.filter(a => a.state === 'uploaded' && a.size > 0).map(a => [a.name, a]));

function checkFeed(feed, tag, platform, sizes) {
  assert.equal('v' + feed.version, tag);
  assert.ok(feed.files?.length > 0 && feed.files.some(file => file.url === feed.path));
  const allowed = Object.values(platform.files).flat();
  for (const file of feed.files) {
    assert.ok(allowed.includes(file.url) && sizes.has(file.url), 'Invalid update file ' + file.url);
    assert.equal(file.size, sizes.get(file.url));
    assert.equal(Buffer.from(file.sha512, 'base64').length, 64);
  }
}

// Existing electron-updater clients always read the newest tag. Until the new
// package arrives, resolve both modern and legacy paths against the old tag.
export function previousFeed(platform, release, bytes) {
  const feed = yaml.load(bytes);
  const files = uploaded(release);
  assert.ok(stable.test(release.tag_name) && !release.draft && !release.prerelease);
  checkFeed(feed, release.tag_name, platform, new Map([...files].map(([k, v]) => [k, v.size])));
  const prefix = '../' + release.tag_name + '/';
  for (const file of feed.files) file.url = prefix + file.url;
  feed.path = prefix + feed.path;
  return yaml.dump(feed, { lineWidth: -1 });
}

export function publishPlatform({ tag, platform, dir, notes }, github) {
  assert.ok(stable.test(tag) && Object.hasOwn(platforms, platform));
  const target = platforms[platform];
  const files = readdirSync(dir).filter(name => name !== target.feed);
  const allowed = Object.values(target.files).flat();
  const sizes = new Map();
  for (const name of files) {
    assert.ok(allowed.includes(name.replace(/\.blockmap$/, '')), 'Unexpected artifact ' + name);
    sizes.set(name, statSync(join(dir, name)).size);
    assert.ok(sizes.get(name) > 0, 'Empty artifact ' + name);
  }
  assert.ok(complete(target, sizes), 'Incomplete ' + platform + ' build');
  const feedPath = join(dir, target.feed);
  const feed = yaml.load(readFileSync(feedPath, 'utf8'));
  checkFeed(feed, tag, target, sizes);
  for (const file of feed.files) {
    const hash = createHash('sha512').update(readFileSync(join(dir, file.url))).digest('base64');
    assert.equal(hash, file.sha512, 'Checksum mismatch for ' + file.url);
  }

  const releases = github.list();
  const published = releases.filter(r => stable.test(r.tag_name) && !r.draft && !r.prerelease)
    .sort((a, b) => b.tag_name.localeCompare(a.tag_name, 'en', { numeric: true }));
  const newest = published[0]?.tag_name;
  assert.ok(!newest || newest.localeCompare(tag, 'en', { numeric: true }) <= 0, 'A newer release exists');
  const release = releases.find(r => r.tag_name === tag) ?? github.create(tag, notes);
  assert.ok(!release.prerelease && !release.immutable, 'Expected an editable app release');
  const existing = uploaded(release);
  const current = existing.get(target.feed);
  if (current && complete(target, existing) && 'v' + yaml.load(github.read(current)).version === tag) {
    console.log('Already uploaded', platform, tag);
  } else {
    // Only this platform's files are eligible for replacement. Upload the
    // updater manifest last so an interrupted upload keeps the previous feed.
    github.upload(tag, files.map(name => join(dir, name)));
    github.upload(tag, [feedPath]);
  }

  if (!release.draft) return;
  for (const other of Object.values(platforms)) {
    if (other === target || existing.has(other.feed)) continue;
    const previous = published.find(r => {
      const assets = uploaded(r);
      return assets.has(other.feed) && complete(other, assets);
    });
    if (!previous) continue;
    // Missing history must never prevent a different OS from shipping.
    try {
      const bytes = github.read(uploaded(previous).get(other.feed));
      const path = join(dir, other.feed);
      writeFileSync(path, previousFeed(other, previous, bytes));
      github.upload(tag, [path]);
    } catch (err) {
      console.warn('::warning::Could not retain ' + other.feed + ' from ' + previous.tag_name + ' – ' + err.message);
    }
  }
  github.publish(release.id);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_REPOSITORY: repo, RELEASE_TAG: tag, PLATFORM: platform } = process.env;
  const gh = (args, input) => execFileSync('gh', args, { encoding: 'utf8', input, maxBuffer: 16 * 1024 * 1024 });
  const api = (path, method = 'GET', body) => JSON.parse(gh(
    ['api', 'repos/' + repo + '/releases' + path, '--method', method, ...(body ? ['--input', '-'] : [])],
    body && JSON.stringify(body)
  ));
  const path = '.github/releases/' + tag + '.md';
  const notes = existsSync(path) ? readFileSync(path, 'utf8') : 'ScholarDraft ' + tag;
  publishPlatform({ tag, platform, dir: 'artifacts', notes }, {
    list: () => api('?per_page=100'),
    create: (tag, body) => api('', 'POST', { tag_name: tag, name: 'ScholarDraft ' + tag, body, draft: true }),
    read: asset => gh(['api', 'repos/' + repo + '/releases/assets/' + asset.id, '-H', 'Accept: application/octet-stream']),
    upload: (tag, paths) => {
      console.log('Uploading', paths.map(p => basename(p)).join(', '));
      gh(['release', 'upload', tag, ...paths, '--repo', repo, '--clobber']);
    },
    publish: id => api('/' + id, 'PATCH', { draft: false, make_latest: 'true' }),
  });
}
