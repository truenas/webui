import { AsyncPipe } from '@angular/common';
import {
  Component, ChangeDetectionStrategy, inject, input, output, signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnCellDefDirective,
  TnIconComponent,
  TnTableColumnDirective,
  TnTableComponent,
  TnTablePagerComponent,
  TnTestIdDirective,
  TnTooltipDirective,
  type TnSortEvent,
} from '@truenas/ui-components';
import { map, startWith, switchMap } from 'rxjs';
import { emptyListTitles } from 'app/constants/empty-configs';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { EmptyType } from 'app/enums/empty-type.enum';
import { AuditEntry } from 'app/interfaces/audit/audit.interface';
import { IxDateComponent } from 'app/modules/dates/pipes/ix-date/ix-date.component';
import { EmptyService } from 'app/modules/empty/empty.service';
import { mapTnSortToTableSort, memoizedRowTag } from 'app/modules/tn-table/utils';
import { auditElements } from 'app/pages/audit/audit.elements';
import { AuditSearchComponent } from 'app/pages/audit/components/audit-search/audit-search.component';
import { AuditApiDataProvider } from 'app/pages/audit/utils/audit-api-data-provider';
import { auditDisplayedColumns } from 'app/pages/audit/utils/audit-columns';
import { AuditServiceLabelPipe } from 'app/pages/audit/utils/audit-service-label.pipe';
import { GetLogImportantDataPipe } from 'app/pages/audit/utils/get-log-important-data.pipe';
import { UserAvatarPipe } from 'app/pages/audit/utils/user-avatar.pipe';

/**
 * The only page-specific half of an empty state: its icon. Audit's glyphs deliberately differ from
 * {@link EmptyService.iconForType} — a spinner while loading, the list icon rather than a rocket
 * for a first use no one can act on (audit records are written by the system, not added by a user).
 * The title and body copy come from {@link EmptyService}, which owns the one place each state's copy
 * is written; the no-data title is audit's own, from {@link emptyListTitles}.
 */
const emptyTypeIcons = new Map<EmptyType, string>([
  [EmptyType.Loading, 'mdi-loading'],
  [EmptyType.Errors, 'mdi-alert-octagon'],
  [EmptyType.NoSearchResults, 'mdi-magnify-scan'],
  [EmptyType.FirstUse, 'mdi-format-list-text'],
  [EmptyType.NoPageData, 'mdi-format-list-text'],
]);

const defaultEmptyIcon = 'mdi-format-list-text';

@Component({
  selector: 'ix-audit-list',
  templateUrl: './audit-list.component.html',
  styleUrls: ['./audit-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    AuditSearchComponent,
    AuditServiceLabelPipe,
    IxDateComponent,
    GetLogImportantDataPipe,
    TnCellDefDirective,
    TnIconComponent,
    TnTableColumnDirective,
    TnTableComponent,
    TnTablePagerComponent,
    TnTestIdDirective,
    TnTooltipDirective,
    TranslateModule,
    UiSearchDirective,
    UserAvatarPipe,
  ],
})
export class AuditListComponent {
  protected readonly emptyService = inject(EmptyService);
  protected readonly emptyTitle = emptyListTitles.audit;

  readonly dataProvider = input.required<AuditApiDataProvider>();

  protected readonly searchableElements = auditElements;
  readonly toggleShowMobileDetails = output<boolean>();
  readonly rowSelected = output<AuditEntry>();

  protected readonly displayedColumns = auditDisplayedColumns;

  /**
   * The header's sort arrow. The page's default sort and a sort restored from the URL are set on the
   * data provider, not through the table, so these follow the provider's `sortingOrPaginationUpdate`;
   * the two-way bindings keep them in step with header clicks.
   */
  protected readonly sortColumn = signal('');
  protected readonly sortDirection = signal<TnSortEvent['direction']>('');

  constructor() {
    toObservable(this.dataProvider).pipe(
      switchMap((provider) => provider.sortingOrPaginationUpdate.pipe(
        startWith(undefined),
        map(() => provider.sorting),
      )),
      takeUntilDestroyed(),
    ).subscribe(({ propertyName, direction }) => {
      const isSorted = Boolean(direction && propertyName);
      this.sortColumn.set(isSorted ? String(propertyName) : '');
      this.sortDirection.set(isSorted ? direction ?? '' : '');
    });
  }

  protected emptyIconFor(type: EmptyType | null | undefined): string {
    return (type && emptyTypeIcons.get(type)) ?? defaultEmptyIcon;
  }

  protected readonly trackByAuditId = (_index: number, row: AuditEntry): string => row.audit_id;

  /**
   * Row tag behind every cell's test id, kept at the value the legacy `ix-table` row carried
   * (`row-audit-<service>-<username>-<event>-<audit id>`) so the ids Release Engineering already
   * selects on still resolve. tn-table has no per-row test id of its own, so the cells are the
   * row's only handle.
   */
  protected readonly uniqueRowTag = memoizedRowTag<AuditEntry>(
    (row) => `audit-${row.service}-${row.username}-${row.event}-${row.audit_id}`,
  );

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider().setSorting(mapTnSortToTableSort<AuditEntry>(event, this.displayedColumns));
  }

  protected onRowClick(row: AuditEntry): void {
    this.rowSelected.emit(row);
    this.toggleShowMobileDetails.emit(true);
  }
}
