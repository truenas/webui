import {
  ChangeDetectionStrategy, Component, input, linkedSignal, output, TrackByFunction, inject,
} from '@angular/core';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { TnIconComponent, TnTestIdDirective } from '@truenas/ui-components';
import { findIndex, isEqual } from 'lodash-es';
import { stripQueryAndFragment } from 'app/helpers/url.helper';
import { WINDOW } from 'app/helpers/window.helper';
import { Option } from 'app/interfaces/option.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { GlobalSearchSection } from 'app/modules/global-search/enums/global-search-section.enum';
import { processHierarchy } from 'app/modules/global-search/helpers/process-hierarchy';
import { UiSearchableElement } from 'app/modules/global-search/interfaces/ui-searchable-element.interface';
import { GlobalSearchSectionsProvider } from 'app/modules/global-search/services/global-search-sections.service';
import { systemSearchMinimumTermLength } from 'app/modules/global-search/services/system-object-search.service';
import { UiSearchProvider } from 'app/modules/global-search/services/ui-search.service';

@Component({
  selector: 'ix-global-search-results',
  templateUrl: './global-search-results.component.html',
  styleUrls: ['./global-search-results.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    TnIconComponent,
    TranslateModule,
  ],
})
export class GlobalSearchResultsComponent {
  protected authService = inject(AuthService);
  private searchProvider = inject(UiSearchProvider);
  private globalSearchSectionsProvider = inject(GlobalSearchSectionsProvider);
  private router = inject(Router);
  private window = inject<Window>(WINDOW);

  readonly searchTerm = input('');
  readonly isLoading = input(false);
  readonly isSearchInputFocused = input(false);
  readonly results = input<UiSearchableElement[]>([]);

  readonly recentSearchRemoved = output();
  /** A system object was chosen. UI results close the search through `UiSearchProvider.select` instead. */
  readonly systemObjectSelected = output();

  readonly GlobalSearchSection = GlobalSearchSection;
  readonly initialResultsLimit = this.globalSearchSectionsProvider.globalSearchInitialLimit;
  readonly trackBySection: TrackByFunction<Option<GlobalSearchSection>> = (_, section) => section.value;

  processHierarchy = processHierarchy;

  initialShowAll: Record<GlobalSearchSection, boolean> = Object.fromEntries(
    Object.values(GlobalSearchSection).map((section) => [section, false]),
  ) as Record<GlobalSearchSection, boolean>;

  /** Which sections show every result instead of the first few. Collapses again on each new search term. */
  protected readonly showAll = linkedSignal<string, Record<GlobalSearchSection, boolean>>({
    source: this.searchTerm,
    computation: () => ({ ...this.initialShowAll }),
  });

  get availableSections(): Option<GlobalSearchSection>[] {
    const uniqueSectionValues = new Set(this.results().map((result) => result.section));

    if (
      this.searchTerm()
      && !uniqueSectionValues.has(GlobalSearchSection.Ui)
      && !uniqueSectionValues.has(GlobalSearchSection.RecentSearches)
    ) {
      uniqueSectionValues.add(GlobalSearchSection.Ui);
    }

    // Listed for every term it searches, so an empty answer reads as "nothing here" rather than "not searched".
    if (this.searchTerm()?.trim().length >= systemSearchMinimumTermLength) {
      uniqueSectionValues.add(GlobalSearchSection.System);
    }

    return this.globalSearchSectionsProvider.searchSections.filter(
      (sectionOption) => uniqueSectionValues.has(sectionOption.value),
    );
  }

  get firstAvailableSearchResult(): UiSearchableElement | null {
    return this.availableSections.flatMap((section) => this.getLimitedSectionResults(section.value))[0];
  }

  selectElement(element: UiSearchableElement): void {
    // A system object has no on-page element to highlight, and is kept out of Recent Searches
    // because names change and objects get deleted.
    const isSystemObject = element.section === GlobalSearchSection.System;
    if (!isSystemObject) {
      this.saveSearchResult(element);
      this.searchProvider.select(element);
    }

    const route = element.anchorRouterLink || element.routerLink;
    if (route?.length && element.queryParams) {
      // `router.url` cannot tell whether the page already shows this target: the Users page writes
      // `?username=` with `Location.replaceState`, and a list's filter can be changed after a link seeded it.
      // So always navigate, as a reload, which still runs when the router's URL is unchanged.
      this.router.navigate(route, { queryParams: element.queryParams, onSameUrlNavigation: 'reload' });
    } else if (route?.length) {
      this.navigateUnlessOnTarget(route);
    }

    if (element.targetHref) {
      this.window.open(element.targetHref, '_blank');
    }

    if (isSystemObject) {
      this.systemObjectSelected.emit();
    }
  }

  private navigateUnlessOnTarget(route: string[]): void {
    const hasWildcard = route[route.length - 1] === '*';
    const navigateTo = hasWildcard ? route.slice(0, -1) : route;

    // Resolve through the router so the target serialises in the same absolute form as
    // `router.url`, keeping the comparisons below exact. Without `relativeTo` it resolves from root,
    // even if a non-absolute route sneaks in.
    const targetPath = stripQueryAndFragment(
      this.router.serializeUrl(this.router.createUrlTree(navigateTo)),
    );

    // Skip navigation when already on the target: a same-URL `router.navigate` still fires
    // `NavigationSkipped`, which master-detail views read as a page change. Prefix matching needs a
    // trailing `*` opt-in, or a sibling like `/credentials/users/api-keys` would count as on `/credentials/users`.
    const currentPath = stripQueryAndFragment(this.router.url);
    const onTargetPath = currentPath === targetPath
      || (hasWildcard && currentPath.startsWith(`${targetPath}/`));
    if (!onTargetPath) {
      this.router.navigate(navigateTo);
    }
  }

  toggleShowAll(section: GlobalSearchSection): void {
    this.showAll.update((showAll) => ({ ...showAll, [section]: !showAll[section] }));
  }

  getLimitedSectionResults(section: GlobalSearchSection): UiSearchableElement[] {
    const sectionResults = this.results().filter((element) => element.section === section);

    if (this.showAll()[section] || sectionResults.length <= this.initialResultsLimit) {
      return sectionResults;
    }

    return sectionResults.slice(0, this.initialResultsLimit);
  }

  getElementsBySection(section: GlobalSearchSection): UiSearchableElement[] {
    return this.results().filter((element) => element?.section === section);
  }

  isSameHierarchyResult(a: UiSearchableElement | null, b: UiSearchableElement | null): boolean {
    return Boolean(a && b && isEqual(a.hierarchy, b.hierarchy));
  }

  removeRecentSearch(event: Event, result: UiSearchableElement): void {
    event.stopPropagation();

    const existingResults = this.readRecentSearches();
    const updatedResults = existingResults.filter((item) => !isEqual(item.hierarchy, result.hierarchy));
    this.window.localStorage.setItem('recentSearches', JSON.stringify(updatedResults));
    this.recentSearchRemoved.emit();
  }

  private readRecentSearches(): UiSearchableElement[] {
    try {
      const parsed: unknown = JSON.parse(this.window.localStorage.getItem('recentSearches') || '[]');
      return Array.isArray(parsed) ? parsed as UiSearchableElement[] : [];
    } catch {
      return [];
    }
  }

  private saveSearchResult(result: UiSearchableElement): void {
    const existingResults = this.readRecentSearches();
    const existingIndex = findIndex(existingResults, (item) => isEqual(item.hierarchy, result.hierarchy));

    if (existingIndex !== -1) existingResults.splice(existingIndex, 1);

    existingResults.unshift(result);

    this.window.localStorage.setItem('recentSearches', JSON.stringify(
      existingResults
        .slice(0, this.globalSearchSectionsProvider.recentSearchesMaximumToSave)
        .map((item) => ({ ...item, section: GlobalSearchSection.RecentSearches })),
    ));
  }
}
