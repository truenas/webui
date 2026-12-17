import { getVersionedDocsRoot, versionDocsUrl } from 'app/helpers/docs-url.helper';

describe('getVersionedDocsRoot', () => {
  it('uses docs/<major>/ for a release from 28 on', () => {
    expect(getVersionedDocsRoot('28.0.0-BETA.1')).toBe('https://www.truenas.com/docs/28/');
    expect(getVersionedDocsRoot('TrueNAS-29.0.1')).toBe('https://www.truenas.com/docs/29/');
  });

  it('uses docs/nightly/ for a MASTER build', () => {
    expect(getVersionedDocsRoot('28.0.0-MASTER+20261215-045533')).toBe('https://www.truenas.com/docs/nightly/');
  });

  it('uses docs/scale/27/ for a 27 release', () => {
    expect(getVersionedDocsRoot('27.0.1')).toBe('https://www.truenas.com/docs/scale/27/');
    expect(getVersionedDocsRoot('TrueNAS-27.1.0')).toBe('https://www.truenas.com/docs/scale/27/');
  });

  it('has no versioned root while the version is unknown or for a release before 27', () => {
    expect(getVersionedDocsRoot(undefined)).toBeUndefined();
    expect(getVersionedDocsRoot(null)).toBeUndefined();
    expect(getVersionedDocsRoot('')).toBeUndefined();
    expect(getVersionedDocsRoot('25.10.1')).toBeUndefined();
  });
});

describe('versionDocsUrl', () => {
  const poolsUrl = 'https://www.truenas.com/docs/scale/storage/pools/managepools/';

  it('moves the page into the 27 tree on a 27 release', () => {
    expect(versionDocsUrl(poolsUrl, '27.1.0'))
      .toBe('https://www.truenas.com/docs/scale/27/storage/pools/managepools/');
  });

  it('moves the page into the running release\'s tree, dropping scale/', () => {
    expect(versionDocsUrl(poolsUrl, '28.0.0-BETA.1'))
      .toBe('https://www.truenas.com/docs/28/storage/pools/managepools/');
    expect(versionDocsUrl(poolsUrl, '28.0.0-MASTER+20261215-045533'))
      .toBe('https://www.truenas.com/docs/nightly/storage/pools/managepools/');
  });

  it('keeps the fragment', () => {
    expect(versionDocsUrl('https://www.truenas.com/docs/scale/systemsettings/update/updatingtruenas/#manual', '28.0.0'))
      .toBe('https://www.truenas.com/docs/28/systemsettings/update/updatingtruenas/#manual');
  });

  it('leaves a link that already names a version alone', () => {
    const kmipUrl = 'https://www.truenas.com/docs/scale/27/credentials/kmip/configuringkmip/';
    expect(versionDocsUrl(kmipUrl, '28.0.0')).toBe(kmipUrl);
    expect(versionDocsUrl('https://www.truenas.com/docs/scale/25.10/storage/', '28.0.0'))
      .toBe('https://www.truenas.com/docs/scale/25.10/storage/');
  });

  it('leaves links outside docs/scale/ alone', () => {
    expect(versionDocsUrl('https://www.truenas.com/docs/hub/', '28.0.0')).toBe('https://www.truenas.com/docs/hub/');
    expect(versionDocsUrl('https://support.ixsystems.com', '28.0.0')).toBe('https://support.ixsystems.com');
  });

  it('stays unversioned when there is no versioned tree to point at', () => {
    expect(versionDocsUrl(poolsUrl, undefined)).toBe(poolsUrl);
    expect(versionDocsUrl(poolsUrl, '25.10.1')).toBe(poolsUrl);
  });
});
