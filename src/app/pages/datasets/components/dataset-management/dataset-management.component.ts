import {
  Breakpoints,
  BreakpointState,
  BreakpointObserver,
} from '@angular/cdk/layout';
import { CdkTreeNodePadding } from '@angular/cdk/tree';
import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, AfterViewInit, OnDestroy, ElementRef, TrackByFunction, HostBinding, computed, viewChild, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatIconButton } from '@angular/material/button';
import {
  ActivatedRoute, NavigationSkipped, NavigationStart, Router,
  RouterLink, RouterLinkActive,
} from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TnIconComponent } from '@truenas/ui-components';
import { uniqBy } from 'lodash-es';
import { Subject, Subscription } from 'rxjs';
import {
  debounceTime,
  filter,
  map,
  switchMap,
} from 'rxjs/operators';
import { datasetEmptyConfig, noSearchResultsConfig } from 'app/constants/empty-configs';
import { DetailsHeightDirective } from 'app/directives/details-height/details-height.directive';
import { EmptyType } from 'app/enums/empty-type.enum';
import { Role } from 'app/enums/role.enum';
import { extractApiErrorDetails } from 'app/helpers/api.helper';
import { WINDOW } from 'app/helpers/window.helper';
import { DatasetDetails } from 'app/interfaces/dataset.interface';
import { EmptyConfig } from 'app/interfaces/empty-config.interface';
import { EmptyComponent } from 'app/modules/empty/empty.component';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { searchDelayConst } from 'app/modules/global-search/constants/delay.const';
import { UiSearchDirectivesService } from 'app/modules/global-search/services/ui-search-directives.service';
import { TreeNodeComponent } from 'app/modules/ix-tree/components/tree-node/tree-node.component';
import {
  TreeVirtualScrollViewComponent,
} from 'app/modules/ix-tree/components/tree-virtual-scroll-view/tree-virtual-scroll-view.component';
import { TreeNodeDefDirective } from 'app/modules/ix-tree/directives/tree-node-def.directive';
import { TreeNodeToggleDirective } from 'app/modules/ix-tree/directives/tree-node-toggle.directive';
import { createFlatTreeControl } from 'app/modules/ix-tree/tree-control.factory';
import { TreeDataSource } from 'app/modules/ix-tree/tree-datasource';
import { TreeExpansion } from 'app/modules/ix-tree/tree-expansion.interface';
import { TreeFlattener } from 'app/modules/ix-tree/tree-flattener';
import { LayoutService } from 'app/modules/layout/layout.service';
import { FakeProgressBarComponent } from 'app/modules/loader/components/fake-progress-bar/fake-progress-bar.component';
import { TestDirective } from 'app/modules/test-id/test.directive';
import { ApiService } from 'app/modules/websocket/api.service';
import { DatasetDetailsPanelComponent } from 'app/pages/datasets/components/dataset-details-panel/dataset-details-panel.component';
import { datasetManagementElements } from 'app/pages/datasets/components/dataset-management/dataset-management.elements';
import { DatasetNodeComponent } from 'app/pages/datasets/components/dataset-node/dataset-node.component';
import { DatasetTreeStore } from 'app/pages/datasets/store/dataset-store.service';
import { datasetNameSortComparer } from 'app/pages/datasets/utils/dataset.utils';
import { SharingTierService } from 'app/pages/sharing/components/sharing-tier.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

@Component({
  selector: 'ix-dataset-management',
  templateUrl: './dataset-management.component.html',
  styleUrls: ['./dataset-management.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EmptyComponent,
    FakeProgressBarComponent,
    BasicSearchComponent,
    DatasetNodeComponent,
    TnIconComponent,
    RouterLink,
    MatIconButton,
    CdkTreeNodePadding,
    TestDirective,
    DetailsHeightDirective,
    DatasetDetailsPanelComponent,
    AsyncPipe,
    TranslateModule,
    TreeVirtualScrollViewComponent,
    TreeNodeComponent,
    TreeNodeDefDirective,
    RouterLinkActive,
    TreeNodeToggleDirective,
    NgTemplateOutlet,
  ],
})
export class DatasetsManagementComponent implements OnInit, AfterViewInit, OnDestroy {
  private api = inject(ApiService);
  private cdr = inject(ChangeDetectorRef);
  private activatedRoute = inject(ActivatedRoute);
  private datasetStore = inject(DatasetTreeStore);
  private router = inject(Router);
  protected translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private breakpointObserver = inject(BreakpointObserver);
  private searchDirectives = inject(UiSearchDirectivesService);
  private layoutService = inject(LayoutService);
  private window = inject<Window>(WINDOW);
  private destroyRef = inject(DestroyRef);
  private sharingTierService = inject(SharingTierService);

  protected tierEnabled = this.sharingTierService.tierEnabled;

  readonly ixTreeHeader = viewChild<ElementRef<HTMLElement>>('ixTreeHeader');
  readonly ixTree = viewChild<ElementRef<HTMLElement>>('ixTree');

  protected readonly requiredRoles = [Role.DatasetWrite];
  protected readonly searchableElements = datasetManagementElements;
  protected readonly searchQuery = signal('');

  isLoading$ = this.datasetStore.isLoading$;
  selectedDataset$ = this.datasetStore.selectedDataset$;
  @HostBinding('class.details-overlay') showMobileDetails = false;
  isMobileView = false;
  systemDataset = toSignal(this.api.call('systemdataset.config').pipe(map((config) => config.pool)));
  isLoading = true;
  subscription = new Subscription();

  // Row geometry the reserved width below is built from. These mirror the row grid in
  // dataset-node.component.scss and the node chrome in ix-tree - keep them in step.
  /** `[cdkTreeNodePaddingIndent]`: how far each tree level indents a row. */
  protected readonly treeIndentPerLevel = 40;
  /** The row's leading toggle: a 40px icon button plus its 10px margin (the leaf spacer is 40px). */
  private readonly rowToggleWidth = 50;
  /** The four fixed value columns (85 + 90 + 95 + 55) plus the row grid's four 8px gaps. */
  private readonly valueColumnsWidth = 357;
  /**
   * Room kept for the deepest row's name, so it can't be squeezed to nothing. Kept small: it
   * is reserved on top of every indent, toggle and value column, and a larger floor made the
   * tree scroll sideways (hiding Usage) on laptop-width windows with the details panel open,
   * even when every name was short (NAS-145874).
   */
  private readonly minNameColumnWidth = 150;

  /**
   * Width of the tree's horizontally scrollable content. Fed to the CSS as
   * `--ix-tree-content-width`: it both reserves the scroll range and stretches the sticky
   * header over it, so the header labels track the columns as you scroll right.
   *
   * It deliberately is NOT measured from the rendered rows, which is what the
   * `viewportResized` handler it replaces used to do. The tree is virtualized, so only a
   * window of rows exists at any moment and the deepest-indented of them decided the
   * scroll range. Scrolling vertically swaps that window; when shallower rows came in the
   * range shrank and the browser clamped `scrollLeft` back towards 0, which left the
   * right-hand columns (Usage) unreachable for the rows at the top of a long list
   * (NAS-144025). Deriving it from the deepest *visible* level keeps the range constant
   * for as long as the tree shows the same nodes.
   */
  protected readonly treeContentWidth = signal<string | null>(null);

  error = toSignal(this.datasetStore.error$);

  emptyConfig = computed<EmptyConfig>(() => {
    const error = this.error();

    const apiError = extractApiErrorDetails(error);
    if (apiError?.reason) {
      return {
        type: EmptyType.Errors,
        large: true,
        title: this.translate.instant('Failed to load datasets'),
        message: this.translate.instant(apiError.reason || apiError?.error?.toString()),
        button: {
          label: this.translate.instant('Retry'),
          action: () => this.datasetStore.loadDatasets(),
        },
      };
    }

    if (this.searchQuery()?.length && !this.dataSource.filteredData.length) {
      return noSearchResultsConfig;
    }

    return {
      ...datasetEmptyConfig,
      button: {
        label: this.translate.instant('Create Pool'),
        action: () => this.createPool(),
      },
    };
  });

  private readonly scrollSubject = new Subject<number>();

  // Flat API
  getLevel = (dataset: DatasetDetails): number => (dataset?.name?.split('/')?.length || 0) - 1;
  isExpandable = (dataset: DatasetDetails): boolean => Number(dataset?.children?.length) > 0;
  treeControl: TreeExpansion<DatasetDetails, string> = createFlatTreeControl<DatasetDetails, string>(
    this.getLevel,
    this.isExpandable,
    { trackBy: (dataset: DatasetDetails) => dataset.id },
  );

  treeFlattener = new TreeFlattener<DatasetDetails, DatasetDetails, string>(
    (dataset) => dataset,
    this.getLevel,
    this.isExpandable,
    () => [],
  );

  dataSource = new TreeDataSource(this.treeControl, this.treeFlattener);
  trackById: TrackByFunction<DatasetDetails> = (index: number, dataset: DatasetDetails): string => dataset?.id;
  readonly hasChild = (_: number, dataset: DatasetDetails): boolean => Number(dataset?.children?.length) > 0;

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationSkipped || event instanceof NavigationStart),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.closeMobileDetails());
  }

  ngOnInit(): void {
    this.datasetStore.loadDatasets();
    this.setupTree();
    this.listenForRouteChanges();
    this.listenForLoading();
    this.listenForDatasetScrolling();
    this.sharingTierService.getTierConfig()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cdr.markForCheck());
  }

  ngAfterViewInit(): void {
    this.breakpointObserver
      .observe([Breakpoints.XSmall, Breakpoints.Small, Breakpoints.Medium])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((state: BreakpointState) => {
        if (state.matches) {
          this.isMobileView = true;
        } else {
          this.closeMobileDetails();
          this.isMobileView = false;
        }
        this.cdr.markForCheck();
      });
  }

  ngOnDestroy(): void {
    if (this.subscription) {
      this.subscription.unsubscribe();
    }
  }

  private listenForLoading(): void {
    this.isLoading$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((isLoading) => {
      this.isLoading = isLoading;
      this.cdr.markForCheck();

      if (!isLoading) {
        setTimeout(() => this.handlePendingGlobalSearchElement(), searchDelayConst * 2);
      }
    });
  }

  protected isSystemDataset(dataset: DatasetDetails): boolean {
    return dataset.name.split('/').length === 1 && this.systemDataset() === dataset.name;
  }

  protected treeHeaderScrolled(): void {
    this.scrollSubject.next(this.ixTreeHeader()?.nativeElement?.scrollLeft || 0);
  }

  /**
   * The header sits outside the tree's scroll container, so it has to be scrolled in code
   * to stay above the columns it labels.
   *
   * Also bound to the tree view's `viewportScrolled`, which fires on the page's VERTICAL
   * scroller. That is deliberate and load-bearing in two ways:
   *
   * - The viewport is set up with `scrollWindow`, so CDK watches the document for scroll
   *   events, while the app actually scrolls `.rightside-content-hold` - whose scroll does
   *   not reach the document. The `resize` this ends up dispatching is what makes the
   *   viewport re-check its offset and swap the rendered rows in; without it the tree stops
   *   virtualizing and leaves blank space where rows should be.
   * - It reads the CURRENT horizontal offset off `.tree-wrapper` rather than trusting the
   *   output's payload. That payload is the CDK viewport's own `scrollLeft`, always 0
   *   because that viewport is not the horizontal scroller, and writing it back reset the
   *   tree and the header to the left edge on every vertical scroll (NAS-144025).
   */
  protected treeScrolled(): void {
    this.scrollSubject.next(this.ixTree()?.nativeElement?.scrollLeft || 0);
  }

  /**
   * Widest row the tree can show = the deepest visible indent plus everything a row always
   * needs. Recomputed only when the shown nodes change (new data, expand/collapse), never
   * while scrolling - see {@link treeContentWidth}.
   *
   * Filtering is not a trigger on purpose: it can only remove nodes, so the visible depth
   * can only shrink, and a width left over from the unfiltered tree stays a safe (never
   * too small) reservation that is already correct again once the search is cleared.
   */
  private updateTreeContentWidth(): void {
    const width = this.maxVisibleLevel() * this.treeIndentPerLevel
      + this.rowToggleWidth + this.valueColumnsWidth + this.minNameColumnWidth;

    this.treeContentWidth.set(`${width}px`);
  }

  /** Deepest level among the nodes the tree actually renders - collapsed subtrees skipped. */
  private maxVisibleLevel(): number {
    const nodes = this.treeControl.dataNodes || [];
    let maxLevel = 0;
    // The nodes are in depth-first order, so everything deeper than a collapsed node and
    // ahead of it is that node's hidden descendants. Infinity while nothing is collapsed.
    let collapsedAtLevel = Number.POSITIVE_INFINITY;

    for (const node of nodes) {
      const level = this.getLevel(node);
      if (level > collapsedAtLevel) {
        continue;
      }

      collapsedAtLevel = this.treeControl.isExpanded(node) ? Number.POSITIVE_INFINITY : level;
      maxLevel = Math.max(maxLevel, level);
    }

    return maxLevel;
  }

  protected onListFiltered(query: string): void {
    this.searchQuery.set(query);
    this.dataSource.filter(query);
    this.cdr.markForCheck();
  }

  protected closeMobileDetails(): void {
    this.showMobileDetails = false;
    this.cdr.markForCheck();
  }

  protected createPool(): void {
    this.router.navigate(['/storage', 'create']);
  }

  protected viewDetails(dataset: DatasetDetails): void {
    this.layoutService.navigatePreservingScroll(this.router, ['/datasets', dataset.id]);

    if (this.isMobileView) {
      this.showMobileDetails = true;

      // focus on details container
      setTimeout(() => (this.window.document.getElementsByClassName('mobile-back-button')?.[0] as HTMLElement)?.focus(), 0);
    }
  }

  private setupTree(): void {
    this.datasetStore.datasets$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (datasets) => {
        this.createDataSource(datasets);
        this.expandDatasetBranch();
        this.updateTreeContentWidth();
        this.cdr.markForCheck();
      },
      error: (error: unknown) => this.errorHandler.showErrorModal(error),
    });

    this.treeControl.expansionModel.changed
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.updateTreeContentWidth();
        this.cdr.markForCheck();
      });

    this.datasetStore.selectedBranch$
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (selectedBranch: DatasetDetails[]) => {
          selectedBranch.forEach((datasetFromSelectedBranch) => {
            const expandedDataset = this.treeControl.dataNodes
              .find((dataset) => dataset.id === datasetFromSelectedBranch.id);

            if (expandedDataset) {
              this.treeControl.expand(expandedDataset);
            }
          });
        },
        error: (error: unknown) => this.errorHandler.showErrorModal(error),
      });
  }

  private createDataSource(datasets: DatasetDetails[]): void {
    this.dataSource = new TreeDataSource(this.treeControl, this.treeFlattener, datasets);
    this.dataSource.filterPredicate = (datasetsToFilter, query = '') => {
      const result: DatasetDetails[] = [];

      const datasetsMatched = datasetsToFilter
        .filter((dataset) => dataset.name.toLowerCase().includes(query.toLowerCase()));

      datasetsMatched.forEach((dataset) => {
        const paths = dataset.id.split('/');

        for (let i = 1; i <= paths.length; i++) {
          const matched = datasetsToFilter.find((parent) => parent.id === paths.slice(0, i).join('/'));
          if (matched) {
            result.push(matched);
          }
        }
      });

      return uniqBy(result, 'id');
    };
    this.dataSource.sortComparer = datasetNameSortComparer;
    this.dataSource.data = datasets;
  }

  private expandDatasetBranch(): void {
    const routeDatasetId = this.activatedRoute.snapshot.paramMap.get('datasetId');
    if (routeDatasetId) {
      this.datasetStore.selectDatasetById(routeDatasetId);
    } else {
      const firstNode = this.treeControl.dataNodes[0];
      if (firstNode) {
        this.router.navigate(['/datasets', firstNode.id]);
      }
    }
  }

  private listenForRouteChanges(): void {
    this.activatedRoute.params
      .pipe(
        switchMap((params) => {
          return this.datasetStore.datasets$.pipe(
            map((datasets) => {
              const selectedDataset = datasets.find((dataset) => dataset.id === params.datasetId);
              if (!selectedDataset && datasets.length) {
                this.router.navigate(['/datasets', datasets[0]?.id], { replaceUrl: true });
              }
              return selectedDataset ? params.datasetId as string : datasets[0]?.id;
            }),
          );
        }),
        filter(Boolean),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((datasetId) => {
        this.datasetStore.selectDatasetById(datasetId);
      });
  }

  private listenForDatasetScrolling(): void {
    this.subscription.add(
      this.scrollSubject
        .pipe(debounceTime(5), takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (scrollLeft: number) => {
            this.window.dispatchEvent(new Event('resize'));
            const treeHeader = this.ixTreeHeader();
            const tree = this.ixTree();

            if (!treeHeader || !tree) {
              return;
            }

            treeHeader.nativeElement.scrollLeft = scrollLeft;
            tree.nativeElement.scrollLeft = scrollLeft;
          },
        }),
    );
  }

  private handlePendingGlobalSearchElement(): void {
    const pendingHighlightElement = this.searchDirectives.pendingUiHighlightElement;

    if (pendingHighlightElement) {
      this.searchDirectives.get(pendingHighlightElement)?.highlight(pendingHighlightElement);
    }
  }
}
