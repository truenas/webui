import { A11yModule } from '@angular/cdk/a11y';
import { DialogRef } from '@angular/cdk/dialog';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { Role } from 'app/enums/role.enum';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyComponent } from 'app/modules/empty/empty.component';
import { GlobalSearchComponent } from 'app/modules/global-search/components/global-search/global-search.component';
import { GlobalSearchResultsComponent } from 'app/modules/global-search/components/global-search-results/global-search-results.component';
import { GlobalSearchSection } from 'app/modules/global-search/enums/global-search-section.enum';
import { UiSearchableElement } from 'app/modules/global-search/interfaces/ui-searchable-element.interface';
import { GlobalSearchSectionsProvider } from 'app/modules/global-search/services/global-search-sections.service';
import { SystemObjectSearchProvider } from 'app/modules/global-search/services/system-object-search.service';
import { UiSearchProvider } from 'app/modules/global-search/services/ui-search.service';
import { SidenavService } from 'app/modules/layout/sidenav.service';
import { SystemInfoState } from 'app/store/system-info/system-info.reducer';
import { selectSystemInfoState } from 'app/store/system-info/system-info.selectors';

const mockedSearchResults = [
  { hierarchy: ['Filtered Result 1'], requiredRoles: [Role.FullAdmin] },
  { hierarchy: ['Test result'], requiredRoles: [Role.FullAdmin] },
];

describe('GlobalSearchComponent', () => {
  let spectator: Spectator<GlobalSearchComponent>;

  const createComponent = createComponentFactory({
    component: GlobalSearchComponent,
    imports: [
      FormsModule,
      ReactiveFormsModule,
      TranslateModule.forRoot(),
      A11yModule,
      EmptyComponent,
      GlobalSearchResultsComponent,
    ],
    providers: [
      provideRouter([]),
      mockAuth(),
      GlobalSearchSectionsProvider,
      { provide: DialogRef, useValue: {} },
      mockProvider(UiSearchProvider, {
        search: jest.fn().mockReturnValue(of(mockedSearchResults)),
        selectionChanged$: of(),
      }),
      mockProvider(SystemObjectSearchProvider, {
        search: jest.fn(() => of([])),
      }),
      mockProvider(SidenavService, {
        isMobile: () => false,
        closeSecondaryMenu: jest.fn(),
      }),
      mockProvider(DialogService, {
        closeAllDialogs: jest.fn(),
      }),
      provideMockStore({
        selectors: [
          {
            selector: selectSystemInfoState,
            value: {
              systemInfo: {
                version: 'TrueNAS-SCALE-27.0.0-MASTER-20240324-065034',
              },
            } as SystemInfoState,
          },
        ],
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should update search results for "Filtered" input & show help section', () => {
    const inputElement = spectator.query('.search-input');

    const mockSearchMethod = spectator.inject(UiSearchProvider).search as unknown as jest.Mock;

    mockSearchMethod.mockImplementation((term) => {
      if (term === 'Filtered') {
        return of([
          { hierarchy: ['Filtered Result 1'], requiredRoles: [Role.FullAdmin] },
        ]);
      }
      return of([]);
    });

    spectator.typeInElement('Filtered', inputElement!);
    jest.advanceTimersByTime(150);
    spectator.detectChanges();

    expect(spectator.component.searchResults).toEqual([
      { hierarchy: ['Filtered Result 1'], requiredRoles: [Role.FullAdmin] },
      {
        hierarchy: ['Search Documentation for «{value}»'],
        section: GlobalSearchSection.Help,
        targetHref: 'https://www.truenas.com/docs/scale/27/search/?query=Filtered',
      },
    ]);

    expect(spectator.component.searchResults).toHaveLength(2);
  });

  it(
    'should handle empty UI search results for "Unknown" input and show only "Documentation Search" section result',
    () => {
      const inputElement = spectator.query('.search-input');

      const mockSearchMethod = spectator.inject(UiSearchProvider).search as unknown as jest.Mock;

      mockSearchMethod.mockImplementation((term) => {
        if (term === 'Unknown') {
          return of([]);
        }
        return of(mockedSearchResults);
      });

      spectator.typeInElement('Unknown', inputElement!);
      jest.advanceTimersByTime(150);
      spectator.detectChanges();

      expect(spectator.component.searchResults).toEqual([
        {
          hierarchy: ['Search Documentation for «{value}»'],
          section: GlobalSearchSection.Help,
          targetHref: 'https://www.truenas.com/docs/scale/27/search/?query=Unknown',
        },
      ]);
      expect(spectator.component.searchResults).toHaveLength(1);
    },
  );

  it('shows UI results before system objects arrive, then lists them under "On This System"', () => {
    const systemResults$ = new Subject<UiSearchableElement[]>();
    jest.spyOn(spectator.inject(SystemObjectSearchProvider), 'search').mockReturnValue(systemResults$);
    (spectator.inject(UiSearchProvider).search as unknown as jest.Mock).mockReturnValueOnce(of([
      { hierarchy: ['Filtered Page'], anchor: 'filtered-page', section: GlobalSearchSection.Ui },
    ]));
    const resultTexts = (): string[] => spectator.queryAll('.search-result').map((result) => result.textContent!.trim());

    spectator.typeInElement('Filtered', spectator.query('.search-input')!);
    jest.advanceTimersByTime(150);
    spectator.detectChanges();

    expect(spectator.inject(SystemObjectSearchProvider).search).toHaveBeenCalledWith('Filtered', 5);
    expect(resultTexts()).toContain('Filtered Page');
    expect(resultTexts()).not.toContain('Users → filtered-user');

    systemResults$.next([{
      hierarchy: ['Users', 'filtered-user'],
      anchor: 'system-user-1',
      routerLink: ['/credentials', 'users'],
      queryParams: { username: 'filtered-user' },
      section: GlobalSearchSection.System,
    }]);
    spectator.detectChanges();

    expect(spectator.queryAll('.section').map((section) => section.textContent!.trim()))
      .toEqual(['UI', 'On This System', 'Help']);
    expect(resultTexts()).toEqual(['Filtered Page', 'Users → filtered-user', 'Search Documentation for «{value}»']);
  });

  it('clears the input and closes the search when a system object is chosen', () => {
    spectator.component.detachOverlay = jest.fn();
    spectator.component.searchControl.setValue('alex');

    spectator.query(GlobalSearchResultsComponent)!.systemObjectSelected.emit();

    expect(spectator.component.searchControl.value).toBe('');
    expect(spectator.component.detachOverlay).toHaveBeenCalled();
  });

  it('should reset search input and results', () => {
    const inputElement = spectator.query('.search-input');
    spectator.typeInElement('Filtered', inputElement!);

    spectator.component.resetInput();
    spectator.detectChanges();

    expect(spectator.component.searchControl.value).toBe('');
    expect(document.activeElement).toBe(spectator.query('input'));
  });

  it('submits the first result on Enter from the input (skips the reset button)', () => {
    const inputElement = spectator.query<HTMLInputElement>('.search-input');

    'Filtered'.split('').forEach((symbol) => {
      if (spectator.component.isSearchInputFocused()) {
        spectator.component.searchControl.setValue(spectator.component.searchControl.value + symbol);
      }
      spectator.dispatchKeyboardEvent(inputElement!, 'keydown', symbol);
    });
    jest.advanceTimersByTime(150);
    spectator.detectChanges();
    expect(spectator.component.searchControl.value).toBe('Filtered');
    expect(spectator.component.searchResults).toHaveLength(3);

    const firstResult = spectator.query<HTMLElement>('.search-result');
    expect(firstResult).toBeTruthy();
    const clickSpy = jest.spyOn(firstResult!, 'click');

    spectator.dispatchKeyboardEvent(inputElement!, 'keydown', 'Enter');

    expect(clickSpy).toHaveBeenCalledTimes(1);
    // Reset button is right after the input in tab order; if Enter were
    // falling through to moveToNextFocusableElement it would clear the field.
    expect(spectator.component.searchControl.value).toBe('Filtered');
  });

  it('should close all backdrops', () => {
    const sidenavService = spectator.inject(SidenavService);
    const dialogService = spectator.inject(DialogService);

    spectator.component.closeAllBackdrops();

    expect(sidenavService.closeSecondaryMenu).toHaveBeenCalled();
    expect(dialogService.closeAllDialogs).toHaveBeenCalled();
  });
});
