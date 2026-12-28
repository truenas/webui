import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnIconHarness } from '@truenas/ui-components';
import { TruesearchPassType, TruesearchState } from 'app/enums/truesearch.enum';
import { TruesearchDatasetStatus, TruesearchStatus } from 'app/interfaces/truesearch.interface';
import {
  TruesearchStatusComponent,
} from 'app/pages/sharing/components/truesearch-status/truesearch-status.component';

const building = {
  dataset: 'tank/docs',
  path: '/mnt/tank/docs',
  state: TruesearchState.Indexing,
  progress: {
    type: TruesearchPassType.Build, entries: 4200, total: 10000, percent: 42,
  },
  last_pass: null,
} as TruesearchDatasetStatus;

const ready = {
  dataset: 'tank/media',
  path: '/mnt/tank/media',
  state: TruesearchState.Ready,
  entries: 50200,
  progress: null,
  last_pass: {
    type: TruesearchPassType.Build,
    ended: { $date: Date.UTC(2026, 11, 2, 10, 0, 0) },
    finished: true,
    entries: 50200,
    errors: 0,
    error: null,
  },
} as TruesearchDatasetStatus;

const failed = {
  dataset: 'tank/broken',
  path: '/mnt/tank/broken',
  state: TruesearchState.Ready,
  entries: 10,
  progress: null,
  last_pass: { finished: false, errors: 0, error: 'Disk went away' },
} as TruesearchDatasetStatus;

const unavailable = {
  dataset: 'tank/locked',
  path: '/mnt/tank/locked',
  state: TruesearchState.Unavailable,
  reason: 'The dataset is locked.',
  progress: null,
  last_pass: null,
} as TruesearchDatasetStatus;

const status = {
  running: true,
  space_low: false,
  datasets: [building, ready, failed, unavailable],
} as TruesearchStatus;

describe('TruesearchStatusComponent', () => {
  let spectator: Spectator<TruesearchStatusComponent>;
  let loader: HarnessLoader;

  const createComponent = createComponentFactory({
    component: TruesearchStatusComponent,
  });

  function setup(props: {
    path?: string; dataset?: string; compact?: boolean; status?: TruesearchStatus | null;
  }): void {
    spectator = createComponent({ props: { status, ...props } });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  }

  function description(): string | null | undefined {
    return spectator.query('.truesearch-status')?.getAttribute('aria-label');
  }

  it('shows a spinning icon and the percent of a running pass', async () => {
    setup({ path: '/mnt/tank/docs' });

    const icon = await loader.getHarness(TnIconHarness);
    expect(await icon.getName()).toBe('mdi-sync');
    expect(spectator.query('tn-icon')).toHaveClass('spinning');
    expect(spectator.query('.label')).toHaveText('Indexing 42%');
    expect(description()).toContain(
      'tank/docs: Building the index: 4,200 of 10,000 entries (42%). Searches find nothing here until it ends.',
    );
  });

  it('shows a ready index with its size and last pass', async () => {
    setup({ dataset: 'tank/media' });

    const icon = await loader.getHarness(TnIconHarness);
    expect(await icon.getName()).toBe('mdi-check-circle');
    expect(spectator.query('.label')).toHaveText('Ready');
    expect(description()).toContain('tank/media: 50,200 entries indexed. Last pass ended 2026-12-02');
  });

  it('keeps a ready index ready while a pass refreshes it, with the pass in the tooltip', async () => {
    const refreshing = {
      ...ready,
      progress: {
        type: TruesearchPassType.Rebuild, entries: 900, total: 1000, percent: 90,
      },
    } as TruesearchDatasetStatus;
    setup({ dataset: 'tank/media', status: { ...status, datasets: [refreshing] } });

    const icon = await loader.getHarness(TnIconHarness);
    expect(await icon.getName()).toBe('mdi-check-circle');
    expect(spectator.query('tn-icon')).not.toHaveClass('spinning');
    expect(spectator.query('.label')).toHaveText('Ready');
    expect(description()).toContain(
      'tank/media: 50,200 entries indexed. Rebuilding the index: 900 of 1,000 entries (90%). '
      + 'Searches use the old index until it ends.',
    );
  });

  it('keeps the last pass problem in the tooltip while a pass refreshes the index', async () => {
    const refreshingFailed = {
      ...failed,
      progress: {
        type: TruesearchPassType.Full, entries: 5, total: 10, percent: 50,
      },
    } as TruesearchDatasetStatus;
    setup({ dataset: 'tank/broken', status: { ...status, datasets: [refreshingFailed] } });

    const icon = await loader.getHarness(TnIconHarness);
    expect(await icon.getName()).toBe('mdi-alert');
    expect(description()).toContain(
      'tank/broken: 10 entries indexed. Updating the index from all files: 5 of 10 entries (50%). '
      + 'Last pass failed: Disk went away',
    );
  });

  it('shows a stopped index', () => {
    const stopped = {
      ...ready, state: TruesearchState.Stopped, progress: null, last_pass: null,
    } as TruesearchDatasetStatus;
    setup({ dataset: 'tank/media', status: { ...status, datasets: [stopped] } });

    expect(spectator.query('.label')).toHaveText('Stopped');
    expect(description()).toContain('tank/media: Stopped.');
  });

  it('warns about a failed last pass', async () => {
    setup({ dataset: 'tank/broken' });

    const icon = await loader.getHarness(TnIconHarness);
    expect(await icon.getName()).toBe('mdi-alert');
    expect(description()).toContain('Last pass failed: Disk went away');
  });

  it('puts the error of a failed pass after the count of entries it could not read', () => {
    const failedWithUnreadable = {
      ...failed,
      last_pass: { ...failed.last_pass, errors: 3 },
    } as TruesearchDatasetStatus;
    setup({ dataset: 'tank/broken', status: { ...status, datasets: [failedWithUnreadable] } });

    expect(description()).toContain(
      'tank/broken: 10 entries indexed. 3 entries could not be read. Last pass failed: Disk went away',
    );
  });

  it('counts single entries in the singular', () => {
    const single = {
      ...ready,
      entries: 1,
      last_pass: { ...ready.last_pass, errors: 1 },
    } as TruesearchDatasetStatus;
    setup({ dataset: 'tank/media', status: { ...status, datasets: [single] } });

    expect(description()).toContain('tank/media: 1 entry indexed.');
    expect(description()).toContain('1 entry could not be read.');
  });

  it('shows why an index is unavailable', async () => {
    setup({ path: '/mnt/tank/locked' });

    const icon = await loader.getHarness(TnIconHarness);
    expect(await icon.getName()).toBe('mdi-alert-circle');
    expect(spectator.query('.label')).toHaveText('Unavailable');
    expect(description()).toContain('Unavailable: The dataset is locked.');
  });

  it('shows the icon alone in compact mode, with the state leading the tooltip', () => {
    setup({ path: '/mnt/tank/docs', compact: true });

    expect(spectator.query('.label')).not.toExist();
    expect(description()).toMatch(/^Indexing 42%\ntank\/docs: Building the index/);
  });

  it('mentions an index running out of space', () => {
    setup({ path: '/mnt/tank/media', status: { ...status, space_low: true } });

    expect(description()).toContain('The TrueSearch index is running out of space.');
  });

  it('renders nothing for a share no index covers', () => {
    setup({ path: '/mnt/tank/other' });

    expect(spectator.query('.truesearch-status')).not.toExist();
  });

  it('renders nothing without a status', () => {
    setup({ path: '/mnt/tank/docs', status: null });

    expect(spectator.query('.truesearch-status')).not.toExist();
  });
});
