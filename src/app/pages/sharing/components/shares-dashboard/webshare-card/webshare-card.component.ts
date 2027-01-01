import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, inject, OnInit, DestroyRef,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatToolbarRow } from '@angular/material/toolbar';
import { MatTooltip } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { tnIconMarker, TnIconComponent } from '@truenas/ui-components';
import {
  filter, switchMap, map, of, catchError, shareReplay, Subject, startWith,
} from 'rxjs';
import { combineLatestWith } from 'rxjs/operators';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { EmptyType } from 'app/enums/empty-type.enum';
import { Role } from 'app/enums/role.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { TruenasConnectStatus } from 'app/enums/truenas-connect-status.enum';
import { helptextSharingWebshare } from 'app/helptext/sharing/webshare/webshare';
import { EmptyConfig } from 'app/interfaces/empty-config.interface';
import { WebShare } from 'app/interfaces/webshare-config.interface';
import { CardAlertBadgeComponent } from 'app/modules/alerts/components/card-alert-badge/card-alert-badge.component';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyComponent } from 'app/modules/empty/empty.component';
import { EmptyService } from 'app/modules/empty/empty.service';
import { AsyncDataProvider } from 'app/modules/ix-table/classes/async-data-provider/async-data-provider';
import { IxTableComponent } from 'app/modules/ix-table/components/ix-table/ix-table.component';
import { actionsColumn } from 'app/modules/ix-table/components/ix-table-body/cells/ix-cell-actions/ix-cell-actions.component';
import { textColumn } from 'app/modules/ix-table/components/ix-table-body/cells/ix-cell-text/ix-cell-text.component';
import { IxTableBodyComponent } from 'app/modules/ix-table/components/ix-table-body/ix-table-body.component';
import { IxTableHeadComponent } from 'app/modules/ix-table/components/ix-table-head/ix-table-head.component';
import { IxTablePagerShowMoreComponent } from 'app/modules/ix-table/components/ix-table-pager-show-more/ix-table-pager-show-more.component';
import { IxTableEmptyDirective } from 'app/modules/ix-table/directives/ix-table-empty.directive';
import { SortDirection } from 'app/modules/ix-table/enums/sort-direction.enum';
import { createTable } from 'app/modules/ix-table/utils';
import { LoaderService } from 'app/modules/loader/loader.service';
import { SlideIn } from 'app/modules/slide-ins/slide-in';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { TestDirective } from 'app/modules/test-id/test.directive';
import { TruenasConnectService } from 'app/modules/truenas-connect/services/truenas-connect.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { ServiceExtraActionsComponent } from 'app/pages/sharing/components/shares-dashboard/service-extra-actions/service-extra-actions.component';
import { ServiceStateButtonComponent } from 'app/pages/sharing/components/shares-dashboard/service-state-button/service-state-button.component';
import { TruesearchStatusService } from 'app/pages/sharing/components/truesearch-status/truesearch-status.service';
import { webShareNameColumn, WebShareTableRow } from 'app/pages/sharing/components/webshare-name-cell/webshare-name-cell.component';
import { WebShareSharesFormComponent } from 'app/pages/sharing/webshare/webshare-shares-form/webshare-shares-form.component';
import { WebShareService } from 'app/pages/sharing/webshare/webshare.service';
import { AppState } from 'app/store';
import { selectService } from 'app/store/services/services.selectors';

@Component({
  selector: 'ix-webshare-card',
  templateUrl: './webshare-card.component.html',
  styleUrls: ['./webshare-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    AsyncPipe,
    MatCard,
    MatToolbarRow,
    MatButton,
    MatTooltip,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    RouterLink,
    TnIconComponent,
    RequiresRolesDirective,
    ServiceStateButtonComponent,
    ServiceExtraActionsComponent,
    TestDirective,
    TranslateModule,
    EmptyComponent,
    IxTableComponent,
    IxTableHeadComponent,
    IxTableBodyComponent,
    IxTableEmptyDirective,
    IxTablePagerShowMoreComponent,
    CardAlertBadgeComponent,
  ],
})
export class WebShareCardComponent implements OnInit {
  protected readonly requiredRoles = [Role.SharingWebshareWrite, Role.SharingWrite];
  protected readonly cardMenuPath = ['sharing', 'webshare'];

  private api = inject(ApiService);
  private slideIn = inject(SlideIn);
  private router = inject(Router);
  private translate = inject(TranslateService);
  private dialog = inject(DialogService);
  private snackbar = inject(SnackbarService);
  protected emptyService = inject(EmptyService);
  private store$ = inject(Store<AppState>);
  private destroyRef = inject(DestroyRef);
  private webShareService = inject(WebShareService);
  private truenasConnectService = inject(TruenasConnectService);
  private loader = inject(LoaderService);
  private truesearchService = inject(TruesearchStatusService);

  service$ = this.store$.select(selectService(ServiceName.WebShare));
  protected dataProvider: AsyncDataProvider<WebShareTableRow>;

  private refreshConfig$ = new Subject<void>();

  isServiceRunning$ = this.service$.pipe(
    map((service) => service?.state === ServiceStatus.Running),
  );

  webShares$ = this.refreshConfig$.pipe(
    startWith(null),
    switchMap(() => this.api.call('sharing.webshare.query', [[]]).pipe(
      catchError(() => of([] as WebShare[])),
    )),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  protected readonly canOpenWebShare = this.webShareService.canOpenWebShare;
  protected readonly hostnameChoices = this.webShareService.hostnameChoices;

  hasTruenasConnect$ = this.truenasConnectService.config$.pipe(
    map((config) => config?.status === TruenasConnectStatus.Configured),
  );

  showNoWebshareUsersNotice$ = this.hasTruenasConnect$.pipe(
    combineLatestWith(this.webShareService.hasWebshareUsers$),
    map(([hasTruenasConnect, hasWebshareUsers]) => hasTruenasConnect && !hasWebshareUsers),
  );

  protected readonly helptext = helptextSharingWebshare;

  emptyConfig: EmptyConfig = {
    type: EmptyType.NoPageData,
    title: '',
    message: this.translate.instant(
      'WebShare service provides web-based file access.<br><br>Users can access these shares if they have the WebShare Enabled option set on their account.',
    ),
    icon: tnIconMarker('webshare', 'custom'),
    large: true,
  };

  /** Live TrueSearch indexing status, shown as an icon beside the name of each indexed share. */
  private readonly truesearchStatus = toSignal(this.truesearchService.webshareStatus$, { initialValue: null });

  columns = createTable<WebShareTableRow>([
    webShareNameColumn({
      title: this.translate.instant('Name'),
      propertyName: 'name',
      truesearchStatus: this.truesearchStatus,
    }),
    textColumn({
      title: this.translate.instant('Path'),
      propertyName: 'path',
    }),
    actionsColumn({
      actions: [
        {
          iconName: tnIconMarker('open-in-new', 'mdi'),
          tooltip: this.translate.instant('Open'),
          onClick: (row) => this.openWebShareByName(row),
          disabled: () => this.webShareService.shareOpenUnavailableReason$.pipe(map((reason) => !!reason)),
          dynamicTooltip: () => this.webShareService.shareOpenUnavailableReason$.pipe(
            map((reason) => reason ?? this.translate.instant('Open')),
          ),
        },
        {
          iconName: tnIconMarker('pencil', 'mdi'),
          tooltip: this.translate.instant('Edit'),
          onClick: (row) => this.doEdit(row),
        },
        {
          iconName: tnIconMarker('delete', 'mdi'),
          tooltip: this.translate.instant('Delete'),
          onClick: (row) => this.doDelete(row),
          requiredRoles: this.requiredRoles,
        },
      ],
    }),
  ], {
    uniqueRowTag: (row) => 'card-webshare-' + row.name,
    ariaLabels: (row) => [row.name, this.translate.instant('WebShare')],
  });

  ngOnInit(): void {
    const webshares$ = this.webShares$.pipe(
      map((shares) => this.webShareService.transformToTableRows(shares)),
      takeUntilDestroyed(this.destroyRef),
    );

    this.dataProvider = new AsyncDataProvider<WebShareTableRow>(webshares$);
    this.dataProvider.setSorting({
      active: 0,
      direction: SortDirection.Asc,
      propertyName: 'name',
    });
    this.dataProvider.load();

    // Trigger hostname lookup to enable WebShare opening when not on truenas.direct domain
    this.webShareService.hostnameMapping$.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      error: () => {
        // Error already handled by catchError in hostnameMapping$
      },
    });
  }

  onAddClicked(): void {
    this.webShareService.openWebShareForm({
      isNew: true,
      name: '',
      path: '',
    }).pipe(
      filter((success) => success),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.refreshConfig$.next();
    });
  }

  openWebShare(): void {
    this.webShareService.openWebShare();
  }

  protected openWebShareThrough(hostname: string): void {
    this.webShareService.openWebShare(undefined, hostname);
  }

  openTruenasConnectDialog(): void {
    this.truenasConnectService.openStatusModal();
  }

  navigateToUsers(): void {
    this.router.navigate(['/credentials', 'users']);
  }

  openWebShareByName(row: WebShareTableRow): void {
    this.webShareService.openWebShare(row.name);
  }

  protected doEdit(row: WebShareTableRow): void {
    const slideInRef$ = this.slideIn.open(WebShareSharesFormComponent, {
      data: {
        id: row.id,
        isNew: false,
        name: row.name,
        path: row.path,
        isHomeBase: row.isHomeBase,
      },
    });

    slideInRef$
      .pipe(filter((result) => !!result?.response), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.refreshConfig$.next();
      });
  }

  protected doDelete(row: WebShareTableRow): void {
    this.dialog.confirm({
      title: this.translate.instant(this.helptext.delete_dialog_title),
      message: this.translate.instant(this.helptext.delete_dialog_message, {
        name: row.name,
        path: row.path,
      }),
      buttonText: this.translate.instant('Delete'),
      buttonColor: 'warn',
    })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          return this.api.call('sharing.webshare.delete', [row.id]).pipe(
            this.loader.withLoader(),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.snackbar.success(this.translate.instant('WebShare deleted'));
          this.refreshConfig$.next();
        },
        error: (error: unknown) => {
          this.dialog.error({
            title: this.translate.instant('Error deleting WebShare'),
            message: (error as Error).message,
          });
        },
      });
  }
}
