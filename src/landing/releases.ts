import platforms from '../../electron/desktop-assets.json';

export interface Release {
  tag_name: string;
  prerelease?: boolean;
  draft?: boolean;
  assets: { name: string; browser_download_url: string; size: number; state?: string }[];
}

export function desktopDownloads(releases: Release[]) {
  const stable = releases.filter(r => !r.draft && !r.prerelease &&
    /^v?\d+\.\d+\.\d+$/.test(r.tag_name) && Array.isArray(r.assets))
    .sort((a, b) => b.tag_name.localeCompare(a.tag_name, 'en', { numeric: true }));

  function findPlatform(platform: keyof typeof platforms) {
    const { feed, files } = platforms[platform];
    for (const release of stable) {
      const assets = new Map(release.assets.filter(a => a.size > 0 && (!a.state || a.state === 'uploaded'))
        .map(a => [a.name, a]));
      const matches = Object.entries<string[]>(files).map(([key, names]) =>
        [key, assets.get(names.find(n => assets.has(n)) ?? '')] as const);
      if (assets.has(feed) && matches.every(([, asset]) => asset)) {
        return { version: release.tag_name, files: Object.fromEntries(matches) };
      }
    }
    return { version: '', files: {} as Record<string, Release['assets'][number]> };
  }

  const windows = findPlatform('windows');
  const macos = findPlatform('macos');
  const linux = findPlatform('linux');
  return {
    versions: { windows: windows.version, macos: macos.version, linux: linux.version },
    files: { ...windows.files, ...macos.files, ...linux.files },
  };
}
