import { versionDocsUrl } from 'app/helpers/docs-url.helper';

describe('versionDocsUrl', () => {
  const poolsUrl = 'https://www.truenas.com/docs/scale/storage/pools/managepools/';

  it('inserts the major version after docs/scale/', () => {
    expect(versionDocsUrl(poolsUrl, '28.0.0-BETA.1'))
      .toBe('https://www.truenas.com/docs/scale/28/storage/pools/managepools/');
    expect(versionDocsUrl(poolsUrl, 'TrueNAS-SCALE-27.0.1'))
      .toBe('https://www.truenas.com/docs/scale/27/storage/pools/managepools/');
  });

  it('keeps the fragment', () => {
    expect(versionDocsUrl('https://www.truenas.com/docs/scale/systemsettings/update/updatingtruenas/#manual', '28.0.0'))
      .toBe('https://www.truenas.com/docs/scale/28/systemsettings/update/updatingtruenas/#manual');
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

  it('stays unversioned while the version is unknown or on a MASTER build', () => {
    expect(versionDocsUrl(poolsUrl, undefined)).toBe(poolsUrl);
    expect(versionDocsUrl(poolsUrl, null)).toBe(poolsUrl);
    expect(versionDocsUrl(poolsUrl, '')).toBe(poolsUrl);
    expect(versionDocsUrl(poolsUrl, 'TrueNAS-SCALE-29.0.0-MASTER-20261215-020000')).toBe(poolsUrl);
  });
});
