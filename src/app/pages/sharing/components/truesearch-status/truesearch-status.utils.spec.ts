import { TruesearchPassType, TruesearchState } from 'app/enums/truesearch.enum';
import { TruesearchDatasetStatus, TruesearchStatus } from 'app/interfaces/truesearch.interface';
import {
  findDatasetIndexes, findShareIndexes, summarizeIndexes, TruesearchSummaryKind,
} from 'app/pages/sharing/components/truesearch-status/truesearch-status.utils';

function row(overrides: Partial<TruesearchDatasetStatus>): TruesearchDatasetStatus {
  return {
    state: TruesearchState.Ready,
    progress: null,
    last_pass: null,
    ...overrides,
  } as TruesearchDatasetStatus;
}

const pool = row({ dataset: 'tank', path: '/mnt/tank' });
const docs = row({ dataset: 'tank/docs', path: '/mnt/tank/docs' });
const docsChild = row({ dataset: 'tank/docs/archive', path: '/mnt/tank/docs/archive' });
const docsSibling = row({ dataset: 'tank/docs2', path: '/mnt/tank/docs2' });
const status = { datasets: [pool, docs, docsChild, docsSibling] } as TruesearchStatus;

describe('findShareIndexes', () => {
  it('returns the index of the dataset holding the share and those of the datasets beneath it', () => {
    expect(findShareIndexes(status, '/mnt/tank/docs')).toEqual([docs, docsChild]);
  });

  it('picks the deepest index above a share in a subdirectory', () => {
    expect(findShareIndexes(status, '/mnt/tank/docs/projects')).toEqual([docs]);
  });

  it('does not take a sibling whose name starts with the share path', () => {
    expect(findShareIndexes(status, '/mnt/tank/docs')).not.toContain(docsSibling);
  });

  it('returns nothing without a status or for a share outside every index', () => {
    expect(findShareIndexes(null, '/mnt/tank/docs')).toEqual([]);
    expect(findShareIndexes(status, '/mnt/other')).toEqual([]);
  });
});

describe('findDatasetIndexes', () => {
  it('returns the index of that dataset only', () => {
    expect(findDatasetIndexes(status, 'tank/docs')).toEqual([docs]);
    expect(findDatasetIndexes(null, 'tank/docs')).toEqual([]);
  });
});

describe('summarizeIndexes', () => {
  const progress = (entries: number, total: number | null, percent: number | null): TruesearchDatasetStatus['progress'] => ({
    type: TruesearchPassType.Build, entries, total, percent,
  } as TruesearchDatasetStatus['progress']);

  it('returns null when nothing is indexed', () => {
    expect(summarizeIndexes([])).toBeNull();
  });

  it('reports a running pass with its percent', () => {
    expect(summarizeIndexes([row({ state: TruesearchState.Indexing, progress: progress(42, 100, 42) })]))
      .toEqual({ kind: TruesearchSummaryKind.Indexing, percent: 42 });
  });

  it('combines several running builds into one percent', () => {
    expect(summarizeIndexes([
      row({ state: TruesearchState.Indexing, progress: progress(50, 100, 50) }),
      row({ state: TruesearchState.Indexing, progress: progress(0, 300, 0) }),
    ])).toEqual({ kind: TruesearchSummaryKind.Indexing, percent: 12 });
  });

  it('reports a ready index as ready while a pass refreshes it', () => {
    expect(summarizeIndexes([row({ progress: progress(50, 100, 50) })]))
      .toEqual({ kind: TruesearchSummaryKind.Ready, percent: null });
  });

  it('leaves a refreshing ready index out of the percent of the builds', () => {
    expect(summarizeIndexes([
      row({ state: TruesearchState.Indexing, progress: progress(10, 100, 10) }),
      row({ progress: progress(900, 1000, 90) }),
    ])).toEqual({ kind: TruesearchSummaryKind.Indexing, percent: 10 });
  });

  it('leaves the percent unknown when a pass has no estimate', () => {
    expect(summarizeIndexes([
      row({ state: TruesearchState.Indexing, progress: progress(50, 100, 50) }),
      row({ state: TruesearchState.Indexing, progress: progress(10, null, null) }),
    ])).toEqual({ kind: TruesearchSummaryKind.Indexing, percent: null });
    expect(summarizeIndexes([row({ state: TruesearchState.Indexing })]))
      .toEqual({ kind: TruesearchSummaryKind.Indexing, percent: null });
  });

  it('puts unavailable before stopped and ready', () => {
    expect(summarizeIndexes([row({}), row({ state: TruesearchState.Unavailable })])?.kind)
      .toBe(TruesearchSummaryKind.Unavailable);
    expect(summarizeIndexes([row({ state: TruesearchState.Stopped })])?.kind).toBe(TruesearchSummaryKind.Stopped);
  });

  it('warns when the last pass failed or could not read some entries', () => {
    const failed = row({ last_pass: { finished: false, errors: 0, error: 'boom' } as TruesearchDatasetStatus['last_pass'] });
    const partial = row({ last_pass: { finished: true, errors: 3, error: null } as TruesearchDatasetStatus['last_pass'] });
    expect(summarizeIndexes([failed])?.kind).toBe(TruesearchSummaryKind.Warning);
    expect(summarizeIndexes([partial])?.kind).toBe(TruesearchSummaryKind.Warning);
  });

  it('reports ready otherwise', () => {
    const clean = row({ last_pass: { finished: true, errors: 0, error: null } as TruesearchDatasetStatus['last_pass'] });
    expect(summarizeIndexes([clean])).toEqual({ kind: TruesearchSummaryKind.Ready, percent: null });
  });
});
