import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, viewChild, OnDestroy, ChangeDetectorRef, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { filter, startWith, tap } from 'rxjs';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { queryParamOnEachNavigation } from 'app/helpers/query-param-on-each-navigation';
import { toUser, User } from 'app/interfaces/user.interface';
import { MasterDetailViewComponent } from 'app/modules/master-detail-view/master-detail-view.component';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { PaginationServerSide } from 'app/modules/tn-table/classes/api-data-provider/pagination-server-side.class';
import { SortingServerSide } from 'app/modules/tn-table/classes/api-data-provider/sorting-server-side.class';
import { SortDirection } from 'app/modules/tn-table/enums/sort-direction.enum';
import { ApiService } from 'app/modules/websocket/api.service';
import { AllUsersHeaderComponent } from 'app/pages/credentials/users/all-users/all-users-header/all-users-header.component';
import { allUsersElements } from 'app/pages/credentials/users/all-users/all-users.elements';
import { UserDetailHeaderComponent } from 'app/pages/credentials/users/all-users/user-details/user-detail-header/user-detail-header.component';
import { UserDetailsComponent } from 'app/pages/credentials/users/all-users/user-details/user-details.component';
import { UserListComponent } from 'app/pages/credentials/users/all-users/user-list/user-list.component';
import { UsersDataProvider } from 'app/pages/credentials/users/all-users/users-data-provider';
import { getDefaultUserTypeFilters } from 'app/pages/credentials/users/all-users/users-search/users-search-presets';
import { setUsernameInUrl } from 'app/pages/credentials/users/router-utils';
import { userPageEntered } from 'app/pages/credentials/users/store/user.actions';
import { UserFormComponent } from 'app/pages/credentials/users/user-form/user-form.component';
import { AppState } from 'app/store';

@Component({
  selector: 'ix-all-users',
  templateUrl: './all-users.component.html',
  styleUrl: './all-users.component.scss',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslateModule,
    UiSearchDirective,
    PageHeaderComponent,
    AllUsersHeaderComponent,
    UserDetailsComponent,
    UserListComponent,
    MasterDetailViewComponent,
    UserDetailHeaderComponent,
  ],
})
export class AllUsersComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private activatedRoute = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private cdr = inject(ChangeDetectorRef);
  private store$ = inject<Store<AppState>>(Store);
  private destroyRef = inject(DestroyRef);
  private formPanel = inject(FormSidePanelService);
  private translate = inject(TranslateService);

  protected readonly dataProvider = new UsersDataProvider(this.api, [getDefaultUserTypeFilters(), {}]);

  // Armed when Add is initiated so the next `user.query` "added" event auto-expands the new row.
  // The form closes the panel with only a boolean, so the created record is read from the event.
  private expandNextAddedUser = false;

  /** The user the URL asked for, selected once the list has loaded unless another row is selected by then. */
  private urlUsername: string | null = null;

  protected readonly searchableElements = allUsersElements;
  protected readonly masterDetailView = viewChild.required(MasterDetailViewComponent);

  ngOnInit(): void {
    this.store$.dispatch(userPageEntered());
    this.setupDataProvider();
    this.listenForUsernameInUrl();
    this.subscribeToUserChanges();
  }

  private setupDataProvider(): void {
    this.urlUsername = this.activatedRoute.snapshot.queryParamMap.get('username') ?? null;
    this.dataProvider.paginationStrategy = new PaginationServerSide();
    this.dataProvider.sortingStrategy = new SortingServerSide();
    this.dataProvider.setSorting({
      propertyName: 'uid',
      direction: SortDirection.Asc,
      active: 0,
    });

    if (this.urlUsername) {
      this.dataProvider.shouldLoadUser(this.urlUsername);
    }

    this.dataProvider.currentPage$.pipe(
      filter(Boolean),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((users) => {
      const name = (this.dataProvider.expandedRow?.username || this.urlUsername) ?? null;

      let selectedUser: User = this.dataProvider.expandedRow || null;

      if (!this.masterDetailView().isMobileView()) {
        selectedUser = name
          ? users.find((user) => user.username === name) ?? users[0]
          : users[0];
      }

      this.dataProvider.expandedRow = selectedUser;
      setUsernameInUrl(this.location, selectedUser?.username);
    });
    this.dataProvider.load();
  }

  /**
   * The router reuses this page when the global search opens a user while the page is shown, so that
   * `?username=` is selected here. Every navigation also clears the selection (`mobileDetailsClosed`).
   */
  private listenForUsernameInUrl(): void {
    queryParamOnEachNavigation(this.router, this.activatedRoute, 'username').pipe(
      filter(Boolean),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((username) => {
      this.urlUsername = username;
      this.dataProvider.expandedRow = null;
      this.dataProvider.shouldLoadUser(username);
      this.dataProvider.load();
    });
  }

  ngOnDestroy(): void {
    this.dataProvider.unsubscribe();
  }

  private subscribeToUserChanges(): void {
    this.api.subscribe('user.query').pipe(
      startWith(null),
      tap((event) => {
        switch (event?.msg) {
          case 'added':
            // The Add panel only reports success as a boolean, so capture the created user here
            // to restore the legacy "auto-expand the newly added row" behaviour.
            if (this.expandNextAddedUser && event.fields) {
              this.expandNextAddedUser = false;
              this.dataProvider.expandedRow = toUser(event.fields);
              setUsernameInUrl(this.location, event.fields.username);
            }
            this.dataProvider.load();
            break;
          case 'changed':
          case 'removed':
            this.dataProvider.load();
            break;
          default:
            break;
        }
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();
  }

  protected onUserSelected(user: User): void {
    if (!user) {
      return;
    }

    this.dataProvider.expandedRow = user;
    setUsernameInUrl(this.location, user.username);

    this.cdr.markForCheck();
  }

  protected onAddUser(): void {
    // Arm before opening so the new user's "added" event (which can arrive before the panel
    // closes) is captured and its row auto-expanded once the list reloads.
    this.expandNextAddedUser = true;
    this.formPanel.open(UserFormComponent, {
      title: this.translate.instant('Add User'),
    });
  }
}
