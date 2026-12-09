import { isAllowedSharePath } from 'app/pages/sharing/utils/root-datasets-validator';

describe('isAllowedSharePath', () => {
  it('allows path that is not root dataset', () => {
    expect(isAllowedSharePath('/mnt/pool/ds')).toBe(true);
    expect(isAllowedSharePath(['mnt', 'pool', 'ds'])).toBe(true);
  });

  it('does not allow root datasets', () => {
    expect(isAllowedSharePath('/mnt/pool')).toBe(false);
    expect(isAllowedSharePath(['mnt', 'pool'])).toBe(false);
  });

  it('allows allowed root datasets', () => {
    expect(isAllowedSharePath('/mnt/pool', ['/mnt/pool'])).toBe(true);
    expect(isAllowedSharePath(['mnt', 'pool'], ['/mnt/pool'])).toBe(true);
  });

  it('allows empty path', () => {
    expect(isAllowedSharePath('')).toBe(true);
    expect(isAllowedSharePath([''])).toBe(true);
  });

  it('allows child path with mnt in name', () => {
    expect(isAllowedSharePath('/mnt/pool/mnt')).toBe(true);
    expect(isAllowedSharePath(['mnt', 'pool', 'mnt'])).toBe(true);
  });
});
