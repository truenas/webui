import {
  ChangeDetectionStrategy, Component, Signal, signal,
} from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { SmbShare } from 'app/interfaces/smb-share.interface';
import { TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { Column, ColumnComponent } from 'app/modules/ix-table/interfaces/column-component.class';
import { TestDirective } from 'app/modules/test-id/test.directive';
import { TruesearchStatusComponent } from 'app/pages/sharing/components/truesearch-status/truesearch-status.component';

/** The share name, with an icon for its TrueSearch indexing state when an index covers the share. */
@Component({
  selector: 'ix-smb-name-cell',
  templateUrl: './smb-name-cell.component.html',
  styleUrls: ['./smb-name-cell.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTooltip, TestDirective, TruesearchStatusComponent],
})
export class SmbNameCellComponent extends ColumnComponent<SmbShare> {
  truesearchStatus: Signal<TruesearchStatus | null> = signal(null);
}

export function smbNameColumn(options: Partial<SmbNameCellComponent>): Column<SmbShare, SmbNameCellComponent> {
  return { type: SmbNameCellComponent, ...options };
}
