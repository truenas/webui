import { splitPath } from 'app/pages/sharing/utils/path-title.utils';

describe('splitPath', () => {
  it('splits off the last segment, keeping the slash with the parent', () => {
    expect(splitPath('/mnt/tank/media')).toEqual({ parent: '/mnt/tank/', name: 'media' });
    expect(splitPath('docs/report.pdf')).toEqual({ parent: 'docs/', name: 'report.pdf' });
  });

  it('keeps a path with nothing to split off whole', () => {
    expect(splitPath('report.pdf')).toEqual({ parent: '', name: 'report.pdf' });
    expect(splitPath('/mnt')).toEqual({ parent: '', name: '/mnt' });
    expect(splitPath('/mnt/tank/')).toEqual({ parent: '', name: '/mnt/tank/' });
    expect(splitPath(null)).toEqual({ parent: '', name: '' });
  });
});
