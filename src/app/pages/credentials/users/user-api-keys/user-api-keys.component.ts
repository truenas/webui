import { AsyncPipe } from '@angular/common';
import {
  Component, OnInit, ChangeDetectionStrategy, DestroyRef, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnButtonComponent,
  TnCellDefDirective,
  TnIconButtonComponent,
  TnRowActionsDefDirective,
  TnTableColumnDirective,
  TnTableComponent,
  TnTablePagerComponent,
  TnTestIdDirective,
  type TnSortEvent,
} from '@truenas/ui-components';
import { uniq } from 'lodash-es';
import {
  filter, map, shareReplay,
} from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { Role } from 'app/enums/role.enum';
import { formatDistanceToNowShortened } from 'app/helpers/format-distance-to-now-shortened';
import { ParamsBuilder } from 'app/helpers/params-builder/params-builder.class';
import { ApiKey } from 'app/interfaces/api-key.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { IxDateComponent } from 'app/modules/dates/pipes/ix-date/ix-date.component';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { SearchInputComponent } from 'app/modules/forms/search-input/components/search-input/search-input.component';
import { SearchProperty } from 'app/modules/forms/search-input/types/search-property.interface';
import { SearchQuery, AdvancedSearchQuery } from 'app/modules/forms/search-input/types/search-query.interface';
import { searchProperties, textProperty, booleanProperty } from 'app/modules/forms/search-input/utils/search-properties.utils';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { YesNoPipe } from 'app/modules/pipes/yes-no/yes-no.pipe';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { ApiDataProvider } from 'app/modules/tn-table/classes/api-data-provider/api-data-provider';
import { PaginationServerSide } from 'app/modules/tn-table/classes/api-data-provider/pagination-server-side.class';
import { SortingServerSide } from 'app/modules/tn-table/classes/api-data-provider/sorting-server-side.class';
import { mapTnSortToTableSort, toUniqueRowTag } from 'app/modules/tn-table/utils';
import { TableTextCellComponent } from 'app/modules/tn-table-cells/text-cell/table-text-cell.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { ApiKeyFormComponent } from 'app/pages/credentials/users/user-api-keys/components/api-key-form/api-key-form.component';
import { userApiKeysElements } from 'app/pages/credentials/users/user-api-keys/user-api-keys.elements';

@Component({
  selector: 'ix-user-api-keys',
  templateUrl: './user-api-keys.component.html',
  styleUrls: ['./user-api-keys.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    TableTextCellComponent,
    SearchInputComponent,
    UiSearchDirective,
    RequiresRolesDirective,
    TnButtonComponent,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective,
    TnRowActionsDefDirective,
    TnIconButtonComponent,
    TnTablePagerComponent,
    IxDateComponent,
    YesNoPipe,
    TranslateModule,
    AsyncPipe,
    PageHeaderComponent,
  ],
})
export class UserApiKeysComponent implements OnInit {
  protected emptyService = inject(EmptyService);
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private dialog = inject(DialogService);

  private authService = inject(AuthService);
  private formPanel = inject(FormSidePanelService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  protected searchQuery: SearchQuery<ApiKey>;
  protected searchProperties: SearchProperty<ApiKey>[] = [];
  protected readonly requiredRoles = [Role.ApiKeyWrite, Role.SharingAdmin, Role.ReadonlyAdmin];
  protected readonly searchableElements = userApiKeysElements;
  protected readonly advancedSearchPlaceholder = this.translate.instant('Name ~ "admin"');

  dataProvider: ApiDataProvider<'api_key.query', ApiKey>;

  protected readonly displayedColumns = ['name', 'username', 'local', 'revoked', 'created_at', 'expires_at'];

  private readonly defaultSort: TnSortEvent = { column: 'created_at', direction: 'desc' };
  protected readonly sortColumn = signal(this.defaultSort.column);
  protected readonly sortDirection = signal(this.defaultSort.direction);
  protected readonly trackById = (_index: number, row: ApiKey): number => row.id;

  protected readonly uniqueRowTag = (row: ApiKey): string => toUniqueRowTag(`api-key-${row.name}`);

  private readonly canWriteApiKeys = toSignal(this.authService.hasRole([Role.ApiKeyWrite]));
  private readonly currentUsername = toSignal(
    this.authService.user$.pipe(filter((user) => !!user), map((user) => user.pw_name)),
  );

  protected isActionDisabled(row: ApiKey): boolean {
    const canWrite = this.canWriteApiKeys();
    const username = this.currentUsername();
    // While auth state is still resolving, keep actions enabled (matches legacy behavior).
    if (canWrite === undefined || username === undefined) {
      return false;
    }
    return !canWrite && row.username !== username;
  }

  protected expiresLabel(row: ApiKey): string {
    return row.expires_at?.$date
      ? formatDistanceToNowShortened(row.expires_at.$date)
      : this.translate.instant('Never');
  }

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider.setSorting(mapTnSortToTableSort<ApiKey>(event, this.displayedColumns));
  }

  private readonly apiKeys$ = this.api.query('api_key.query').pipe(shareReplay({ bufferSize: 1, refCount: true }));

  protected readonly nameSuggestions$ = this.apiKeys$.pipe(
    map((keys) => uniq(keys.map((key) => ({ label: key.name, value: key.name })))),
  );

  protected readonly usernameSuggestions$ = this.apiKeys$.pipe(
    map((keys) => uniq(keys.map((key) => ({ label: key.username, value: key.username })))),
  );

  ngOnInit(): void {
    this.dataProvider = new ApiDataProvider<'api_key.query', ApiKey>(this.api, 'api_key.query');
    this.dataProvider.paginationStrategy = new PaginationServerSide();
    this.dataProvider.sortingStrategy = new SortingServerSide();
    this.setDefaultSort();
    this.dataProvider.load();

    this.handleUsernameQueryParams();
    this.setSearchProperties();
  }

  setDefaultSort(): void {
    this.dataProvider.setSorting(mapTnSortToTableSort<ApiKey>(this.defaultSort, this.displayedColumns));
  }

  openForm(apiKey?: ApiKey): void {
    this.formPanel.open(ApiKeyFormComponent, {
      title: apiKey ? this.translate.instant('Edit API Key') : this.translate.instant('Add API Key'),
      inputs: { editingKey: apiKey },
    }).onSuccess(() => this.dataProvider.load(), this.destroyRef);
  }

  doDelete(apiKey: ApiKey): void {
    this.dialog.confirmDelete({
      title: this.translate.instant('Delete API Key'),
      message: this.translate.instant('Are you sure you want to delete the <b>{name}</b> API Key?', { name: apiKey.name }),
      call: () => this.api.call('api_key.delete', [apiKey.id]),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.dataProvider.load());
  }

  private setSearchProperties(): void {
    this.searchProperties = searchProperties<ApiKey>([
      textProperty('name', this.translate.instant('Name'), this.nameSuggestions$),
      textProperty('username', this.translate.instant('Username'), this.usernameSuggestions$),
      booleanProperty('revoked', this.translate.instant('Revoked')),
    ]);
  }

  onSearch(query: SearchQuery<ApiKey>): void {
    if (!query) {
      return;
    }

    this.searchQuery = query;

    if (query?.isBasicQuery) {
      const term = `(?i)${query.query || ''}`;
      const params = new ParamsBuilder<ApiKey>()
        .filter('name', '~', term)
        .orFilter('username', '~', term)
        .getParams();

      this.dataProvider.setParams(params);
    }

    if (query && !query.isBasicQuery) {
      this.dataProvider.setParams([(query as AdvancedSearchQuery<ApiKey>).filters]);
    }

    this.dataProvider.load();
  }

  private handleUsernameQueryParams(): void {
    this.route.queryParams.pipe(
      filter((params) => params.userName),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((params) => {
      this.onSearch({
        isBasicQuery: true,
        query: params.userName as string,
      });
    });
  }
}
