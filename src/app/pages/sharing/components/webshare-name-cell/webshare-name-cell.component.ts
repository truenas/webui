import {
  ChangeDetectionStrategy, Component, Signal, signal,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { TnIconComponent, TnTooltipDirective } from '@truenas/ui-components';
import { TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { Column, ColumnComponent } from 'app/modules/ix-table/interfaces/column-component.class';
import { TestDirective } from 'app/modules/test-id/test.directive';
import { TruesearchStatusComponent } from 'app/pages/sharing/components/truesearch-status/truesearch-status.component';

export interface WebShareTableRow {
  id: number;
  name: string;
  path: string;
  isHomeBase?: boolean;
}

@Component({
  selector: 'ix-webshare-name-cell',
  templateUrl: './webshare-name-cell.component.html',
  styleUrls: ['./webshare-name-cell.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnIconComponent,
    TnTooltipDirective,
    TestDirective,
    TranslateModule,
    TruesearchStatusComponent,
  ],
})
export class WebShareNameCellComponent extends ColumnComponent<WebShareTableRow> {
  /** Set where the state shows as an icon beside the name, rather than in a column of its own. */
  truesearchStatus: Signal<TruesearchStatus | null> = signal(null);
}

export function webShareNameColumn(
  options: Partial<WebShareNameCellComponent>,
): Column<WebShareTableRow, WebShareNameCellComponent> {
  return { type: WebShareNameCellComponent, ...options };
}
