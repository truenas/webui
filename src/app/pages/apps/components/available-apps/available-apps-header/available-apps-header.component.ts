import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject, linkedSignal, signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { form } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  tnIconMarker, TnButtonComponent, TnChipInputComponent, TnFormFieldComponent, TnIconComponent, TnInputComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { NgxSkeletonLoaderModule } from 'ngx-skeleton-loader';
import {
  debounceTime, distinctUntilChanged, Observable, of, skip,
} from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { AppExtraCategory } from 'app/enums/app-extra-category.enum';
import { Role } from 'app/enums/role.enum';
import { helptextApps } from 'app/helptext/apps/apps';
import { AppsFiltersSort } from 'app/interfaces/apps-filters-values.interface';
import { Option } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { FilterSelectListComponent } from 'app/pages/apps/components/filter-select-list/filter-select-list.component';
import { AppsFilterStore } from 'app/pages/apps/store/apps-filter-store.service';
import { AppsStore } from 'app/pages/apps/store/apps-store.service';
import { InstalledAppsStore } from 'app/pages/apps/store/installed-apps-store.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface AppsFilterModel {
  sort: AppsFiltersSort | null;
  categories: string[];
}

@Component({
  selector: 'ix-available-apps-header',
  templateUrl: './available-apps-header.component.html',
  styleUrls: ['./available-apps-header.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnInputComponent,
    TnButtonComponent,
    TnIconComponent,
    TnChipInputComponent,
    TnFormFieldComponent,
    TranslateModule,
    NgxSkeletonLoaderModule,
    AsyncPipe,
    TnTestIdDirective,
    RequiresRolesDirective,
    FilterSelectListComponent,
    RouterLink,
  ],
})
export class AvailableAppsHeaderComponent {
  private translate = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);
  protected applicationsStore = inject(AppsStore);
  protected appsFilterStore = inject(AppsFilterStore);
  protected installedAppsStore = inject(InstalledAppsStore);
  private errorHandler = inject(ErrorHandlerService);
  private destroyRef = inject(DestroyRef);

  protected readonly requiredRoles = [Role.AppsWrite, Role.CatalogWrite];

  /** Both forms start from what the store already applies, which survives a trip to a category and back. */
  private readonly filters = signal<AppsFilterModel>({
    sort: this.appsFilterStore.filterValues().sort || null,
    categories: toFormModel(this.appsFilterStore.filterValues().categories || []),
  });

  protected readonly form = form(this.filters);

  private readonly searchQuery = signal(this.appsFilterStore.searchQuery());

  protected readonly searchField = form(this.searchQuery);

  /** Opens by itself once a filter is applied, and stays open until the user closes it. */
  protected readonly showFilters = linkedSignal<boolean, boolean>({
    source: this.appsFilterStore.isFilterApplied,
    computation: (isFilterApplied, previous) => !!previous?.value || isFilterApplied,
  });

  /** Latches on the first finished catalog load, so that a later refresh keeps the counts on screen. */
  protected readonly areLoaded = linkedSignal<boolean, boolean>({
    source: this.applicationsStore.isLoading,
    computation: (isLoading, previous) => !!previous?.value || !isLoading,
  });

  sortOptions$: Observable<Option[]> = of([
    { label: this.translate.instant('Category'), value: null },
    { label: this.translate.instant('App Name'), value: AppsFiltersSort.Title },
    { label: this.translate.instant('Updated Date'), value: AppsFiltersSort.LastUpdate },
    { label: this.translate.instant('Popularity'), value: AppsFiltersSort.PopularityRank },
  ]);

  readonly AppExtraCategory = AppExtraCategory;

  constructor() {
    toObservable(this.searchQuery).pipe(
      debounceTime(200),
      distinctUntilChanged(),
      takeUntilDestroyed(),
    ).subscribe((searchQuery) => {
      this.appsFilterStore.applySearchQuery(searchQuery);
    });

    // `skip(1)` passes over the values the form opened with, which the store has already applied.
    toObservable(this.filters).pipe(
      skip(1),
      debounceTime(400),
      takeUntilDestroyed(),
    ).subscribe(() => {
      this.applyFilters();
    });
  }

  refreshCatalog(): void {
    this.applicationsStore.syncCatalog({ title: this.translate.instant(helptextApps.refreshing) })
      .pipe(
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.applicationsStore.initialize();
        this.installedAppsStore.initialize();
        this.cdr.markForCheck();
      });
  }

  changeFiltersVisible(): void {
    this.showFilters.update((showFilters) => !showFilters);
  }

  applyFilters(): void {
    this.appsFilterStore.applyFilters({
      sort: this.filters().sort,
      categories: this.filters().categories,
    });
  }

  protected readonly tnIconMarker = tnIconMarker;
}
