import { AsyncPipe, TitleCasePipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, Injector, OnDestroy, OnInit, computed, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { form } from '@angular/forms/signals';
import {
  ActivatedRoute,
  Router,
  RouterLink,
} from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import {
  tnIconMarker, TnButtonComponent, TnInputComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { NgxSkeletonLoaderModule } from 'ngx-skeleton-loader';
import {
  BehaviorSubject, debounceTime, distinctUntilChanged, map, skip,
} from 'rxjs';
import { noSearchResultsConfig } from 'app/constants/empty-configs';
import { AvailableApp } from 'app/interfaces/available-app.interface';
import { EmptyComponent } from 'app/modules/empty/empty.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { AppCardComponent } from 'app/pages/apps/components/available-apps/app-card/app-card.component';
import {
  categorySearchParam,
} from 'app/pages/apps/components/available-apps/category-search-param.constant';
import { CustomAppButtonComponent } from 'app/pages/apps/components/available-apps/custom-app-button/custom-app-button.component';
import { AppsFilterStore } from 'app/pages/apps/store/apps-filter-store.service';
import { AppsStore } from 'app/pages/apps/store/apps-store.service';

/** Matches the debounce the Discover header's search box uses. */
const searchDebounceMs = 200;

@Component({
  selector: 'ix-category-view',
  templateUrl: './category-view.component.html',
  styleUrls: ['./category-view.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeaderComponent,
    CustomAppButtonComponent,
    NgxSkeletonLoaderModule,
    AsyncPipe,
    signalFormImports,
    TnTestIdDirective,
    AppCardComponent,
    EmptyComponent,
    TranslateModule,
    TnButtonComponent,
    TnInputComponent,
    TitleCasePipe,
    RouterLink,
  ],
})
export class CategoryViewComponent implements OnInit, OnDestroy {
  protected router = inject(Router);
  private activatedRoute = inject(ActivatedRoute);
  private applicationsStore = inject(AppsStore);
  private appsFilterStore = inject(AppsFilterStore);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);

  protected readonly category = toSignal(this.activatedRoute.params.pipe(map((params) => params['category'] as string)));
  protected pageTitle$ = new BehaviorSubject('Category');
  protected readonly apps = this.appsFilterStore.searchedFilteredApps;
  protected readonly searchQuery = this.appsFilterStore.searchQuery;

  /**
   * Both stores have to be counted in: the catalog load, and the category fetch `applyFilters()`
   * kicks off. Watching only the catalog leaves the page blank - no skeletons, no cards, just the
   * "Back to Discover Page" button - for as long as the category request is in flight.
   */
  protected readonly isLoading = computed(() => {
    return this.applicationsStore.isLoading() || this.appsFilterStore.isFiltering();
  });

  /** What the search box holds. {@link searchQuery} follows it, debounced. */
  private readonly typedQuery = signal('');

  protected readonly searchField = form(this.typedQuery);

  ngOnInit(): void {
    const category = this.category();
    if (!category) {
      console.error('Missing category parameter');
      this.router.navigate(['/apps']);
      return;
    }

    this.pageTitle$.next(category.replace(/-/g, ' '));
    this.appsFilterStore.applyFilters({
      categories: [category],
      sort: null,
    });

    this.setUpSearch();
  }

  ngOnDestroy(): void {
    // Keeps the search term, so that going back to Discover does not silently drop it.
    this.appsFilterStore.resetFiltersKeepingSearch();
  }

  protected trackByAppId(id: number, app: AvailableApp): string {
    return `${app.latest_version}-${app.train}-${app.name}`;
  }

  /**
   * The query parameter is the source of truth: it carries the term over from Discover, survives a
   * reload and makes a searched category shareable. Without one, the store's term is inherited, so the
   * bare `/apps/available/all` links (`Show All`, the `Available Apps` count) narrow the category
   * instead of dropping the term. The inherited term goes into the URL straight away, so the box, the
   * grid and the address bar never disagree.
   */
  private setUpSearch(): void {
    const paramQuery = this.activatedRoute.snapshot.queryParamMap.get(categorySearchParam);
    const searchQuery = paramQuery ?? this.appsFilterStore.searchQuery();

    this.typedQuery.set(searchQuery);
    this.appsFilterStore.applySearchQuery(searchQuery);

    if (paramQuery === null && searchQuery) {
      this.writeSearchQueryToUrl(searchQuery);
    }

    // `skip(1)` passes over the term set above, which is already applied.
    toObservable(this.typedQuery, { injector: this.injector }).pipe(
      skip(1),
      debounceTime(searchDebounceMs),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((query) => {
      this.appsFilterStore.applySearchQuery(query);
      this.writeSearchQueryToUrl(query);
    });
  }

  private writeSearchQueryToUrl(searchQuery: string): void {
    this.router.navigate([], {
      relativeTo: this.activatedRoute,
      queryParams: { [categorySearchParam]: searchQuery || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected readonly noSearchResultsConfig = noSearchResultsConfig;
  protected readonly tnIconMarker = tnIconMarker;
}
