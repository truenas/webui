import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
import { createRoutingFactory, SpectatorRouting, mockProvider } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { TnEmptyComponent, TnEmptyHarness, TnTreeVirtualScrollViewComponent } from '@truenas/ui-components';
import { MockComponent, MockComponents, MockDirective } from 'ng-mocks';
import { firstValueFrom, NEVER, of, Subject } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { DetailsHeightDirective } from 'app/directives/details-height/details-height.directive';
import { JsonRpcError } from 'app/interfaces/api-message.interface';
import { DatasetDetails } from 'app/interfaces/dataset.interface';
import { ZfsTierRewriteJobEntry } from 'app/interfaces/zfs-tier.interface';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { BasicSearchHarness } from 'app/modules/forms/search-input/components/basic-search/basic-search.harness';
import { LayoutService } from 'app/modules/layout/layout.service';
import { FakeProgressBarComponent } from 'app/modules/loader/components/fake-progress-bar/fake-progress-bar.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { DatasetDetailsPanelComponent } from 'app/pages/datasets/components/dataset-details-panel/dataset-details-panel.component';
import { DatasetsManagementComponent } from 'app/pages/datasets/components/dataset-management/dataset-management.component';
import { DatasetNodeComponent } from 'app/pages/datasets/components/dataset-node/dataset-node.component';
import { DatasetTreeStore } from 'app/pages/datasets/store/dataset-store.service';
import { mockSharingTierService } from 'app/pages/sharing/components/testing/mock-sharing-tier.utils';
import { WebUiDatasetDetailsEntry } from 'app/services/dataset/webui-dataset-details.utils';
import { ApiCallError } from 'app/services/errors/error.classes';

describe('DatasetsManagementComponent', () => {
  let spectator: SpectatorRouting<DatasetsManagementComponent>;
  let loader: HarnessLoader;
  let router: Router;
  let location: Location;

  const initialDatasets = [
    { id: 'first', name: 'First Dataset' },
    { id: 'second', name: 'Second Dataset' },
  ] as DatasetDetails[];
  const datasets = signal(initialDatasets);
  const error = signal<unknown>(null);
  const selectedBranch = signal<DatasetDetails[] | null>(null);
  const isLoading = signal(false);
  const tierJobUpdates$ = new Subject<ZfsTierRewriteJobEntry>();

  const createComponent = createRoutingFactory({
    component: DatasetsManagementComponent,
    imports: [
      BasicSearchComponent,
      FakeProgressBarComponent,
    ],
    overrideComponents: [
      [
        DatasetsManagementComponent,
        {
          remove: { imports: [DatasetNodeComponent] },
          add: { imports: [MockComponent(DatasetNodeComponent)] },
        },
      ],
    ],
    providers: [
      mockAuth(),
      mockApi([
        mockCall('systemdataset.config', { pool: 'Second Dataset' } as CallResponse<WebUiApiDirectory, 'systemdataset.config'>),
      ]),
      mockProvider(DatasetTreeStore, {
        datasets,
        error,
        loadDatasets: jest.fn(),
        refreshDatasets: jest.fn(),
        selectedBranch,
        selectedDataset: signal(null),
        isLoading,
        pendingSelectionId: signal(null),
        selectDatasetById: () => {},
      }),
      mockSharingTierService({ jobUpdates$: tierJobUpdates$ }),
    ],
  });

  beforeEach(() => {
    datasets.set(initialDatasets);
    error.set(null);
    selectedBranch.set(null);
    isLoading.set(false);
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    router = spectator.inject(Router);
    location = spectator.inject(Location);
  });

  it('should automatically navigate to the first dataset on init', () => {
    spectator.detectChanges();

    expect(router.navigate).toHaveBeenCalledWith(['/datasets', 'first'], { replaceUrl: true });
  });

  it('should navigate back to the previous route when back button is clicked', async () => {
    await router.navigate(['/previous-route']);
    await router.navigate(['/datasets']);

    spectator.detectChanges();

    expect(router.navigate).toHaveBeenCalledWith(['/datasets', 'first'], { replaceUrl: true });

    location.back();

    expect(router.navigate).toHaveBeenCalledWith(['/previous-route']);
  });

  it('checks if the dataset tree is rendered', () => {
    expect(spectator.query(TnTreeVirtualScrollViewComponent)).toBeTruthy();
  });

  it('should display error when datasets loading fails', async () => {
    error.set(new ApiCallError({
      data: {
        reason: 'Network Error',
      },
    } as JsonRpcError));
    datasets.set([]);

    spectator.detectChanges();

    const empty = await loader.getHarness(TnEmptyHarness);
    expect(await empty.getTitle()).toBe('Failed to load datasets');
    expect(await empty.getDescription()).toBe('Network Error');
    // white-box: TnEmptyHarness has no getter for icon / action text
    expect(spectator.query(TnEmptyComponent)!.icon()).toBe('alert-octagon');
    expect(spectator.query(TnEmptyComponent)!.actionText()).toBe('Retry');
  });

  it('should display empty state when no datasets', async () => {
    error.set(null);
    datasets.set([]);
    spectator.detectChanges();

    const empty = await loader.getHarness(TnEmptyHarness);
    expect(await empty.getTitle()).toBe('No Datasets');
    // white-box: TnEmptyHarness has no getter for icon / action text
    expect(spectator.query(TnEmptyComponent)!.icon()).toBe('dataset-root');
    expect(spectator.query(TnEmptyComponent)!.actionText()).toBe('Create Pool');
  });

  it('refreshes the datasets in the background when a tier job appears or changes status', () => {
    const store = spectator.inject(DatasetTreeStore);

    tierJobUpdates$.next({ tier_job_id: 'pool/dataset@1' } as ZfsTierRewriteJobEntry);

    expect(store.refreshDatasets).toHaveBeenCalledTimes(1);
  });

  it('refreshes the datasets in the background once a burst of dataset changes settles', async () => {
    jest.useFakeTimers();
    const store = spectator.inject(DatasetTreeStore);
    const api = spectator.inject(MockApiService);
    spectator.detectChanges();
    await jest.advanceTimersByTimeAsync(0);

    api.emitEvent('zfs.resource.list', { msg: 'removed', collection: 'zfs.resource.list', id: 'pool/old' });
    api.emitEvent('zfs.resource.list', { msg: 'removed', collection: 'zfs.resource.list', id: 'pool/older' });
    await jest.advanceTimersByTimeAsync(999);
    expect(store.refreshDatasets).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    expect(store.refreshDatasets).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('filters the tree while no dataset is selected', async () => {
    error.set(null);
    datasets.set([{ id: 'first', name: 'First Dataset' }] as DatasetDetails[]);
    spectator.detectChanges();
    const search = await loader.getHarness(BasicSearchHarness);

    await search.setValue('first');

    expect(await search.getValue()).toBe('first');
    expect(spectator.query('.details-container')).not.toExist();
  });

  describe('expanding the selected branch', () => {
    function makeTree(): DatasetDetails[] {
      return [
        { id: 'pool', name: 'pool', children: [{ id: 'pool/a' }] },
        { id: 'pool/a', name: 'pool/a', children: [{ id: 'pool/a/b' }] },
        { id: 'pool/a/b', name: 'pool/a/b', children: [{ id: 'pool/a/b/c' }] },
        { id: 'pool/a/b/c', name: 'pool/a/b/c', children: [] },
      ] as DatasetDetails[];
    }

    function branchTo(id: string): DatasetDetails[] {
      return datasets().filter((dataset) => id === dataset.id || id.startsWith(`${dataset.id}/`));
    }

    function isExpanded(id: string): boolean {
      const { treeControl } = spectator.component;
      return treeControl.isExpanded(treeControl.dataNodes.find((dataset) => dataset.id === id)!);
    }

    // white-box: the virtual scroll viewport has no height in jsdom, so it renders no rows to click.
    // This calls the rows' (click) handler directly.
    function clickRow(id: string): void {
      const dataset = spectator.component.treeControl.dataNodes.find((node) => node.id === id)!;
      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['viewDetails'](dataset);
      spectator.detectChanges();
    }

    beforeEach(() => {
      spectator.setRouteParam('datasetId', 'pool');
      datasets.set(makeTree());
      spectator.detectChanges();
    });

    it('opens the first pool when the page is entered with nothing selected', () => {
      spectator.setRouteParam('datasetId', undefined);
      datasets.set(makeTree());
      spectator.detectChanges();

      expect(isExpanded('pool')).toBe(true);
      expect(isExpanded('pool/a')).toBe(false);
    });

    it('opens the first pool when a deep link names a dataset that does not exist', () => {
      expect(isExpanded('pool')).toBe(false);

      spectator.setRouteParam('datasetId', 'pool/gone');
      spectator.detectChanges();

      expect(isExpanded('pool')).toBe(true);
      expect(isExpanded('pool/a')).toBe(false);
    });

    it('expands the ancestors of a deep-linked dataset, but not the dataset itself', () => {
      selectedBranch.set(branchTo('pool/a/b'));
      spectator.detectChanges();

      expect(isExpanded('pool')).toBe(true);
      expect(isExpanded('pool/a')).toBe(true);
      expect(isExpanded('pool/a/b')).toBe(false);
    });

    it('toggles the selected row when it is clicked, and only selects another row', () => {
      selectedBranch.set(branchTo('pool'));
      spectator.detectChanges();
      expect(isExpanded('pool')).toBe(false);

      clickRow('pool');
      expect(isExpanded('pool')).toBe(true);

      clickRow('pool');
      expect(isExpanded('pool')).toBe(false);

      clickRow('pool');
      clickRow('pool/a');
      expect(isExpanded('pool/a')).toBe(false);
    });

    it('keeps a selected dataset the user collapsed collapsed after a reload', () => {
      selectedBranch.set(branchTo('pool/a'));
      spectator.detectChanges();
      expect(isExpanded('pool')).toBe(true);

      spectator.component.treeControl.collapse(spectator.component.treeControl.dataNodes[0]);
      datasets.set(makeTree());
      selectedBranch.set(branchTo('pool/a'));
      spectator.detectChanges();

      expect(isExpanded('pool')).toBe(false);
    });

    describe('searching', () => {
      /** Ids of the rows the tree renders: collapsed subtrees are left out. */
      async function visibleRows(): Promise<string[]> {
        const rows = await firstValueFrom(spectator.component.dataSource.connect());
        return rows.map((dataset) => dataset.id);
      }

      async function search(query: string): Promise<void> {
        const searchInput = await loader.getHarness(BasicSearchHarness);
        if (query) {
          await searchInput.setValue(query);
        } else {
          await searchInput.clearInput();
        }
        // The data source debounces the filter.
        await jest.advanceTimersByTimeAsync(200);
        spectator.detectChanges();
      }

      beforeEach(() => {
        jest.useFakeTimers();
      });

      afterEach(() => {
        jest.useRealTimers();
      });

      it('opens the ancestors of a match under a collapsed parent', async () => {
        expect(isExpanded('pool')).toBe(false);

        await search('a/b/c');

        expect(await visibleRows()).toEqual(['pool', 'pool/a', 'pool/a/b', 'pool/a/b/c']);
      });

      it('opens the ancestors of a match that arrives after the search began', async () => {
        // The search box is there while the page loads, over an empty tree.
        isLoading.set(true);
        datasets.set([]);
        spectator.detectChanges();
        await search('a/b/c');

        isLoading.set(false);
        datasets.set(makeTree());
        spectator.detectChanges();

        expect(await visibleRows()).toEqual(['pool', 'pool/a', 'pool/a/b', 'pool/a/b/c']);
      });

      it('keeps an ancestor the user collapsed during a search collapsed after a reload', async () => {
        await search('a/b/c');
        spectator.component.treeControl.collapse(spectator.component.treeControl.dataNodes[1]);

        datasets.set(makeTree());
        spectator.detectChanges();

        expect(isExpanded('pool/a')).toBe(false);
      });

      it('restores what was open before the search once it is cleared', async () => {
        await search('a/b/c');
        await search('');

        expect(isExpanded('pool')).toBe(false);
        expect(await visibleRows()).toEqual(['pool']);
      });

      it('keeps a dataset selected during the search in view once it is cleared', async () => {
        await search('a/b/c');
        selectedBranch.set(branchTo('pool/a/b/c'));
        spectator.detectChanges();

        await search('');

        expect(await visibleRows()).toEqual(['pool', 'pool/a', 'pool/a/b', 'pool/a/b/c']);
      });
    });
  });

  describe('details on a phone', () => {
    let layoutService: LayoutService;

    beforeEach(() => {
      // Holds back the timer that focuses the back button, which would outlive the test.
      jest.useFakeTimers();
      spectator.setRouteParam('datasetId', 'first');
      spectator.detectChanges();
      layoutService = spectator.inject(LayoutService);
      jest.spyOn(layoutService, 'setMobileDetailsOpen');
      spectator.component.isMobileView = true;
    });

    afterEach(() => {
      jest.clearAllTimers();
      jest.useRealTimers();
    });

    // white-box: the virtual scroll viewport has no height in jsdom, so it renders no rows to click.
    function selectDataset(): void {
      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['viewDetails'](initialDatasets[1]);
      spectator.detectChanges();
    }

    it('locks the page scroller when a dataset is selected', () => {
      selectDataset();

      expect(layoutService.setMobileDetailsOpen).toHaveBeenCalledWith(true);
    });

    it('unlocks the page scroller when the details are closed', () => {
      selectDataset();

      // white-box: the mocked store selects no dataset, so no details panel renders its back button.
      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['closeMobileDetails']();

      expect(layoutService.setMobileDetailsOpen).toHaveBeenLastCalledWith(false);
    });

    it('unlocks the page scroller when the page is left', () => {
      selectDataset();

      spectator.fixture.destroy();

      expect(layoutService.setMobileDetailsOpen).toHaveBeenLastCalledWith(false);
    });
  });

  describe('horizontal scroll width', () => {
    // The tree is virtualized, so the scroll range must not be measured from the rendered
    // rows - scrolling vertically would then reset the horizontal position (NAS-144025).
    // It is reserved from the deepest level the tree currently shows instead.
    function reservedWidth(): string {
      return spectator.query<HTMLElement>('.table-container')!.style.getPropertyValue('--ix-tree-content-width');
    }

    beforeEach(() => {
      error.set(null);
      // Selected, so the page does not open the first pool as it does when entered with nothing selected.
      spectator.setRouteParam('datasetId', 'pool');
      datasets.set([
        { id: 'pool', name: 'pool', children: [{ id: 'pool/child' }] },
        { id: 'pool/child', name: 'pool/child', children: [] },
      ] as DatasetDetails[]);
      spectator.detectChanges();
    });

    it('reserves room for the value columns only while the tree is collapsed', () => {
      expect(reservedWidth()).toBe('615px');
    });

    it('reserves one more indent once a deeper row becomes visible', () => {
      spectator.component.treeControl.expand(spectator.component.treeControl.dataNodes[0]);
      spectator.detectChanges();

      expect(reservedWidth()).toBe('655px');
    });
  });
});

// With the real store: the reload a create starts unmounts the details panel, which a mocked store never does.
describe('DatasetsManagementComponent opening a dataset just created', () => {
  let spectator: SpectatorRouting<DatasetsManagementComponent>;
  /** One subject per `webui.dataset.details` call, answered by the test. */
  let answers: Subject<WebUiDatasetDetailsEntry[]>[];

  function row(name: string): WebUiDatasetDetailsEntry {
    return {
      id: name, name, properties: {}, user_properties: {}, consumers: {}, tasks: {},
    } as WebUiDatasetDetailsEntry;
  }
  const pool = row('pool');
  const created = row('pool/new');

  const createComponent = createRoutingFactory({
    component: DatasetsManagementComponent,
    detectChanges: false,
    params: { datasetId: 'pool' },
    overrideComponents: [
      [
        DatasetsManagementComponent,
        {
          remove: { imports: [DatasetNodeComponent, DatasetDetailsPanelComponent, DetailsHeightDirective] },
          add: {
            imports: [
              MockComponents(DatasetNodeComponent, DatasetDetailsPanelComponent),
              MockDirective(DetailsHeightDirective),
            ],
          },
        },
      ],
    ],
    providers: [
      mockAuth(),
      mockProvider(ApiService, {
        call: jest.fn((method: string) => {
          if (method !== 'webui.dataset.details') {
            return of({ pool: 'pool' });
          }
          const answer$ = new Subject<WebUiDatasetDetailsEntry[]>();
          answers.push(answer$);
          return answer$;
        }),
        subscribe: jest.fn(() => NEVER),
      }),
      mockSharingTierService({ jobUpdates$: new Subject<ZfsTierRewriteJobEntry>() }),
    ],
  });

  /** Answers the latest `webui.dataset.details` call. */
  async function respond(datasets: WebUiDatasetDetailsEntry[]): Promise<void> {
    const answer$ = answers[answers.length - 1];
    answer$.next(datasets);
    answer$.complete();
    await spectator.fixture.whenStable();
  }

  beforeEach(async () => {
    answers = [];
    spectator = createComponent();
    spectator.detectChanges();
    await respond([pool]);
  });

  it('opens the new dataset once the reload that brings it in has answered', async () => {
    const router = spectator.inject(Router);
    const store = spectator.inject(DatasetTreeStore);

    store.datasetCreated('pool/new');
    await spectator.fixture.whenStable();
    expect(router.navigate).not.toHaveBeenCalledWith(['/datasets', 'pool/new']);

    await respond([pool, created]);

    expect(router.navigate).toHaveBeenCalledWith(['/datasets', 'pool/new']);
    expect(store.pendingSelectionId()).toBeNull();
  });

  it('stays on the current dataset when the reload does not contain the new one', async () => {
    const router = spectator.inject(Router);
    const store = spectator.inject(DatasetTreeStore);

    store.datasetCreated('pool/new');
    await respond([pool]);

    expect(router.navigate).not.toHaveBeenCalledWith(['/datasets', 'pool/new']);
    expect(store.pendingSelectionId()).toBeNull();
  });
});
