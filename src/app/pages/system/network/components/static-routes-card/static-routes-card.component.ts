import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, OnInit, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnCardComponent, TnCardFooterActionsDirective, TnCardHeaderDirective,
  TnCellDefDirective, TnDialog, TnRowActionsDefDirective,
  TnTableColumnDirective, TnTableComponent, tnIconMarker, type TnSortEvent,
} from '@truenas/ui-components';
import { filter, map } from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { EmptyType } from 'app/enums/empty-type.enum';
import { Role } from 'app/enums/role.enum';
import { translated } from 'app/helpers/translated.helper';
import { StaticRoute, toStaticRoute } from 'app/interfaces/static-route.interface';
import { EmptyService } from 'app/modules/empty/empty.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { AsyncDataProvider } from 'app/modules/tn-table/classes/async-data-provider/async-data-provider';
import { TablePagerShowMoreComponent } from 'app/modules/tn-table/components/table-pager-show-more/table-pager-show-more.component';
import { IconActionConfig } from 'app/modules/tn-table/interfaces/icon-action-config.interface';
import {
  convertStringToId, dataProviderLoading, dataProviderRows, mapTnSortToTableSort,
} from 'app/modules/tn-table/utils';
import {
  TableActionsCellComponent,
} from 'app/modules/tn-table-cells/actions-cell/table-actions-cell.component';
import { TableTextCellComponent } from 'app/modules/tn-table-cells/text-cell/table-text-cell.component';
import { TooltipComponent } from 'app/modules/tooltip/tooltip.component';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  StaticRouteDeleteDialog,
} from 'app/pages/system/network/components/static-route-delete-dialog/static-route-delete-dialog.component';
import { getStaticRouteFormConfig } from 'app/pages/system/network/components/static-route-form/static-route.form-config';
import { staticRoutesCardElements } from 'app/pages/system/network/components/static-routes-card/static-routes-card.elements';

@Component({
  selector: 'ix-static-routes',
  templateUrl: './static-routes-card.component.html',
  styleUrls: ['./static-routes-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TableTextCellComponent,
    TnCardComponent,
    TnCardHeaderDirective,
    TnCardFooterActionsDirective,
    TnButtonComponent,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective,
    TnRowActionsDefDirective,
    TableActionsCellComponent,
    UiSearchDirective,
    RequiresRolesDirective,
    TablePagerShowMoreComponent,
    TranslateModule,
    TooltipComponent,
  ],
})
export class StaticRoutesCardComponent implements OnInit {
  private tnDialog = inject(TnDialog);
  private api = inject(ApiService);
  private formPanel = inject(FormSidePanelService);
  private translate = inject(TranslateService);
  private emptyService = inject(EmptyService);
  private destroyRef = inject(DestroyRef);

  protected readonly searchableElements = staticRoutesCardElements.elements;
  protected readonly requiredRoles = [Role.NetworkInterfaceWrite];

  private readonly staticRoutes$ = this.api.query('staticroute.query').pipe(
    map((routes) => routes.map(toStaticRoute)),
    takeUntilDestroyed(this.destroyRef),
  );

  dataProvider = new AsyncDataProvider<StaticRoute>(this.staticRoutes$);
  protected readonly rows = dataProviderRows(this.dataProvider);
  protected readonly isLoading = dataProviderLoading(this.dataProvider);
  protected readonly displayedColumns = ['destination', 'gateway'];

  private readonly defaultSort: TnSortEvent = { column: 'destination', direction: 'asc' };
  protected readonly sortColumn = signal(this.defaultSort.column);
  protected readonly sortDirection = signal(this.defaultSort.direction);

  private readonly emptyType = toSignal(this.dataProvider.emptyType$);

  // Keep the page-specific message for the no-records case, but surface the API
  // error state distinctly instead of masking it as "No static routes configured".
  // `translated`, not a plain computed: only the error branch reads the language through
  // `titleForType`, so the fallback would otherwise freeze on the locale loaded first.
  protected readonly emptyMessage = translated(() => {
    return this.emptyType() === EmptyType.Errors
      ? this.emptyService.titleForType(EmptyType.Errors)
      : this.translate.instant('No static routes configured');
  });

  protected readonly emptyIcon = computed(() => this.emptyService.iconForTypeOrDefault(this.emptyType(), ''));

  protected readonly actions: IconActionConfig<StaticRoute>[] = [
    {
      iconName: tnIconMarker('pencil', 'mdi'),
      tooltip: this.translate.instant('Edit'),
      onClick: (row) => this.doEdit(row),
    },
    {
      iconName: tnIconMarker('delete', 'mdi'),
      tooltip: this.translate.instant('Delete'),
      requiredRoles: this.requiredRoles,
      onClick: (row) => this.doDelete(row),
    },
  ];

  protected readonly uniqueRowTag = (row: StaticRoute): string => (
    convertStringToId('static-route-' + row.destination + '-' + row.gateway)
  );

  protected ariaLabel(row: StaticRoute): string {
    return [row.description, this.translate.instant('Static Route')].join(' ');
  }

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider.setSorting(mapTnSortToTableSort<StaticRoute>(event, this.displayedColumns));
  }

  ngOnInit(): void {
    this.setDefaultSort();
    this.getStaticRoutes();
  }

  private getStaticRoutes(): void {
    this.dataProvider.load();
  }

  private setDefaultSort(): void {
    this.dataProvider.setSorting(mapTnSortToTableSort<StaticRoute>(this.defaultSort, this.displayedColumns));
  }

  protected doAdd(): void {
    this.formPanel.openForm(getStaticRouteFormConfig(this.api, this.translate, undefined), {
      title: this.translate.instant('Add Static Route'),
    }).onSuccess(() => this.getStaticRoutes(), this.destroyRef);
  }

  private doEdit(route: StaticRoute): void {
    this.formPanel.openForm(getStaticRouteFormConfig(this.api, this.translate, route), {
      title: this.translate.instant('Edit Static Route'),
      editData: route,
    }).onSuccess(() => this.getStaticRoutes(), this.destroyRef);
  }

  private doDelete(route: StaticRoute): void {
    this.tnDialog.open(StaticRouteDeleteDialog, {
      data: route,
    }).closed
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.getStaticRoutes();
      });
  }
}
