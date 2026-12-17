import { extractVersion } from 'app/modules/global-search/helpers/extract-version';

const docsRoot = 'https://www.truenas.com/docs/';
const scaleDocsRoot = `${docsRoot}scale/`;

/** The first major whose docs live at `docs/<major>/` rather than `docs/scale/<version>/`. */
const firstUnscopedDocsMajor = 28;

/** 27 is the first release whose `scale/` tree is named by its major alone (`scale/27/`, not `scale/27.1/`). */
const firstScaleMajorOnlyDocsMajor = 27;

/**
 * Root of the docs tree for the running system: `docs/scale/27/` for a 27 release, `docs/<major>/` for a release
 * from 28 on, `docs/nightly/` for a MASTER build (the release in development). `undefined` while the version is
 * unknown or for an older release, whose tree (`docs/scale/<major.minor>/`) a webui built from this branch never
 * runs on.
 */
export function getVersionedDocsRoot(systemVersion: string | null | undefined): string | undefined {
  if (!systemVersion) {
    return undefined;
  }
  if (systemVersion.includes('MASTER')) {
    return `${docsRoot}nightly/`;
  }

  const major = extractVersion(systemVersion);
  if (!major || Number(major) < firstScaleMajorOnlyDocsMajor) {
    return undefined;
  }
  if (Number(major) < firstUnscopedDocsMajor) {
    return `${scaleDocsRoot}${major}/`;
  }
  return `${docsRoot}${major}/`;
}

/**
 * Moves an unversioned `docs/scale/<page>` link into the running system's docs tree (see `getVersionedDocsRoot`).
 * Left as written: links outside `docs/scale/`, links that already name a version (pinned to a release whose
 * page later trees dropped), and any link while there is no versioned tree to point at.
 */
export function versionDocsUrl(url: string, systemVersion: string | null | undefined): string {
  if (!url.startsWith(scaleDocsRoot)) {
    return url;
  }

  const page = url.slice(scaleDocsRoot.length);
  if (/^\d+(?:\.\d+)*\//.test(page)) {
    return url;
  }

  const versionedRoot = getVersionedDocsRoot(systemVersion);
  return versionedRoot ? `${versionedRoot}${page}` : url;
}
