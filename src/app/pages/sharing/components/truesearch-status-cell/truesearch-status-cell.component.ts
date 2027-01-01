import {
  ChangeDetectionStrategy, Component, Signal, signal,
} from '@angular/core';
import { TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { Column, ColumnComponent } from 'app/modules/ix-table/interfaces/column-component.class';
import { TruesearchStatusComponent } from 'app/pages/sharing/components/truesearch-status/truesearch-status.component';
import { findShareIndexes } from 'app/pages/sharing/components/truesearch-status/truesearch-status.utils';

interface IndexedShare {
  path: string;
  /** WebShare home shares show no indexing state. */
  isHomeBase?: boolean;
}

@Component({
  selector: 'ix-truesearch-status-cell',
  templateUrl: './truesearch-status-cell.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TruesearchStatusComponent],
})
export class TruesearchStatusCellComponent<T extends IndexedShare> extends ColumnComponent<T> {
  truesearchStatus: Signal<TruesearchStatus | null> = signal(null);
}

export function truesearchStatusColumn<T extends IndexedShare>(
  options: Partial<TruesearchStatusCellComponent<T>>,
): Column<T, TruesearchStatusCellComponent<T>> {
  return { type: TruesearchStatusCellComponent, disableSorting: true, ...options };
}

/**
 * Adds the TrueSearch column before the actions while an index covers one of the rows. It is kept out of the columns
 * the user picks from, because it comes and goes with the indexes.
 */
export function withTruesearchColumn<T extends IndexedShare>(
  columns: Column<T, ColumnComponent<T>>[],
  truesearchColumn: Column<T, ColumnComponent<T>>,
  rows: T[],
  status: TruesearchStatus | null,
): Column<T, ColumnComponent<T>>[] {
  if (!rows.some((row) => !row.isHomeBase && findShareIndexes(status, row.path).length > 0)) {
    return columns;
  }
  return [...columns.slice(0, -1), truesearchColumn, ...columns.slice(-1)];
}
