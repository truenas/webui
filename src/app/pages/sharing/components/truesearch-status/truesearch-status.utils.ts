import { TruesearchState } from 'app/enums/truesearch.enum';
import { TruesearchDatasetStatus, TruesearchStatus } from 'app/interfaces/truesearch.interface';

export enum TruesearchSummaryKind {
  Indexing = 'indexing',
  Unavailable = 'unavailable',
  Stopped = 'stopped',
  Warning = 'warning',
  Ready = 'ready',
}

export interface TruesearchSummary {
  kind: TruesearchSummaryKind;
  /** Percent done of the passes running, or `null` when nothing runs or the indexer cannot estimate it. */
  percent: number | null;
}

function isSameOrBeneath(path: string, parent: string): boolean {
  const base = parent.replace(/\/+$/, '');
  return path === base || path.startsWith(`${base}/`);
}

/**
 * The indexes that cover a share: the one of the dataset that holds the share's directory — the deepest index whose
 * root is at or above it — and the ones of the datasets beneath the share, which it indexes as well.
 */
export function findShareIndexes(status: TruesearchStatus | null, sharePath: string): TruesearchDatasetStatus[] {
  if (!status || !sharePath) {
    return [];
  }

  const own = status.datasets
    .filter((row) => isSameOrBeneath(sharePath, row.path))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const beneath = status.datasets.filter((row) => row !== own && isSameOrBeneath(row.path, sharePath));

  return own ? [own, ...beneath] : beneath;
}

export function findDatasetIndexes(status: TruesearchStatus | null, dataset: string): TruesearchDatasetStatus[] {
  return status?.datasets.filter((row) => row.dataset === dataset) ?? [];
}

/**
 * Whether searches cannot use the index yet because its first build has not ended. A pass that refreshes an index
 * searches already use leaves it `READY`, so `progress` alone does not mean indexing.
 */
export function isIndexing(row: TruesearchDatasetStatus): boolean {
  return row.state === TruesearchState.Indexing;
}

/** Whether the last pass over the index failed, stopped early or could not read some entries. */
export function hasLastPassProblem(row: TruesearchDatasetStatus): boolean {
  const lastPass = row.last_pass;
  return Boolean(lastPass) && (!lastPass.finished || lastPass.errors > 0 || Boolean(lastPass.error));
}

/**
 * Overall percent done of the passes running. With one pass that is its own estimate; with several it is the
 * entries read out of the total of all of them, so it is known only when every pass has an estimate.
 */
function overallPercent(rows: TruesearchDatasetStatus[]): number | null {
  const passes = rows.map((row) => row.progress).filter((progress) => !!progress);
  if (passes.length === 1) {
    return passes[0].percent;
  }
  if (!passes.length || passes.some((progress) => !progress.total)) {
    return null;
  }

  const entries = passes.reduce((sum, progress) => sum + progress.entries, 0);
  const total = passes.reduce((sum, progress) => sum + (progress.total ?? 0), 0);
  return Math.min(100, Math.floor((entries / total) * 100));
}

/** One state for the indexes of a share or dataset, the most pressing first. */
export function summarizeIndexes(rows: TruesearchDatasetStatus[]): TruesearchSummary | null {
  if (!rows.length) {
    return null;
  }

  const indexing = rows.filter(isIndexing);
  if (indexing.length) {
    return { kind: TruesearchSummaryKind.Indexing, percent: overallPercent(indexing) };
  }
  if (rows.some((row) => row.state === TruesearchState.Unavailable)) {
    return { kind: TruesearchSummaryKind.Unavailable, percent: null };
  }
  if (rows.every((row) => row.state === TruesearchState.Stopped)) {
    return { kind: TruesearchSummaryKind.Stopped, percent: null };
  }
  if (rows.some(hasLastPassProblem)) {
    return { kind: TruesearchSummaryKind.Warning, percent: null };
  }
  return { kind: TruesearchSummaryKind.Ready, percent: null };
}
