import { extractVersion } from 'app/modules/global-search/helpers/extract-version';

const scaleDocsRoot = 'https://www.truenas.com/docs/scale/';

/**
 * Points a `truenas.com/docs/scale/…` link at the running major's docs: `…/scale/storage/` → `…/scale/28/storage/`.
 * Left unchanged: links outside `docs/scale/`, links that already name a version (pinned to a release
 * whose page later docs dropped), and an unknown version or a MASTER build, since the docs tree for an
 * unreleased major may not exist yet while the unversioned tree always does.
 */
export function versionDocsUrl(url: string, systemVersion: string | null | undefined): string {
  if (!url.startsWith(scaleDocsRoot)) {
    return url;
  }

  const path = url.slice(scaleDocsRoot.length);
  if (/^\d+(?:\.\d+)*\//.test(path)) {
    return url;
  }

  const version = systemVersion && !systemVersion.includes('MASTER') ? extractVersion(systemVersion) : undefined;
  if (!version) {
    return url;
  }

  return `${scaleDocsRoot}${version}/${path}`;
}
