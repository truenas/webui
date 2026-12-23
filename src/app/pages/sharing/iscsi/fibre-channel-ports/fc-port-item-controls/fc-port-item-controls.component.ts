import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, inject, input,
} from '@angular/core';
import {
  FieldTree, hidden, required, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TnFormFieldComponent, TnSelectComponent } from '@truenas/ui-components';
import { map } from 'rxjs';
import { NewOrExisting } from 'app/enums/new-or-existing.enum';
import { FcPortFormValue } from 'app/interfaces/fibre-channel.interface';
import { Option } from 'app/interfaces/option.interface';
import { optionTestIdByKebabLabel } from 'app/modules/forms/ix-forms/constants/tn-select-option-test-id.constant';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { ApiService } from 'app/modules/websocket/api.service';

/**
 * One Fibre Channel port of a target: an existing port (`port`), or a new NPIV virtual port on a host (`host_id`).
 * `mode` picks which of the two is used; the other one is hidden.
 */
export interface FcPortRow {
  mode: NewOrExisting;
  port: string | null;
  host_id: number | null;
}

export function newFcPortRow(port: string | null = null): FcPortRow {
  return { mode: NewOrExisting.Existing, port, host_id: null };
}

/** The rules of one row, applied by the form that owns the rows: `applyEach(path.fcPorts, fcPortRowSchema)`. */
export function fcPortRowSchema(row: SchemaPathTree<FcPortRow>): void {
  hidden(row.port, { when: ({ valueOf }) => valueOf(row.mode) !== NewOrExisting.Existing });
  required(row.port);
  hidden(row.host_id, { when: ({ valueOf }) => valueOf(row.mode) !== NewOrExisting.New });
  required(row.host_id);
}

/**
 * What a row sends: the field its mode does not use is `null`, as the Reactive controls were once the mode
 * switch had cleared and disabled them.
 */
export function fcPortRowValue(row: FcPortRow): FcPortFormValue {
  return {
    port: row.mode === NewOrExisting.Existing ? row.port : null,
    host_id: row.mode === NewOrExisting.New ? row.host_id : null,
  };
}

@Component({
  selector: 'ix-fc-port-item-controls',
  templateUrl: './fc-port-item-controls.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    TnFormFieldComponent,
    TnSelectComponent,
    TranslateModule,
  ],
})
export class FcPortItemControlsComponent {
  private api = inject(ApiService);
  private translate = inject(TranslateService);

  /** This row of the parent's `fcPorts`. Its rules are {@link fcPortRowSchema}. */
  readonly row = input.required<FieldTree<FcPortRow>>();

  /** Row position in the parent's fcPorts array; scopes this row's test ids and DOM ids. */
  readonly index = input.required<number>();

  readonly isEdit = input(false);
  readonly currentPort = input<string | null>(null);
  readonly usedPhysicalPorts = input.required<string[]>();
  readonly availablePorts = input.required<string[]>();

  protected readonly NewOrExisting = NewOrExisting;

  // Mode options for dropdown. A plain array: tn-select takes a synchronous [options].
  protected readonly modeOptions = [
    { label: this.translate.instant('Use existing port'), value: NewOrExisting.Existing },
    { label: this.translate.instant('Create new virtual port'), value: NewOrExisting.New },
  ] as Option[];

  /**
   * Port labels ('fc0/1') carry a letter→digit boundary that the library's kebab does not split
   * but lodash — and therefore the id this replaced — did. Keying off the kebab-cased label keeps
   * `option-…-fc-0-1` and, for the host select, keeps the id off `host.id`, a per-appliance DB row
   * id that no test could rely on.
   */
  protected readonly portOptionTestIdKey = optionTestIdByKebabLabel;

  protected readonly existingPortOptions = computed(() => {
    const availablePorts = this.availablePorts();
    const usedPhysicalPorts = this.usedPhysicalPorts();
    const currentPort = this.currentPort();

    // Filter out ports that share physical port prefix with OTHER selections
    let options = availablePorts
      .filter((port) => {
        const portPhysicalPrefix = port.split('/')[0];
        return !usedPhysicalPorts.includes(portPhysicalPrefix);
      })
      .map((value) => ({ label: value, value } as Option));

    // Add current port in edit mode (always show current selection)
    if (this.isEdit() && currentPort && !options.some((option) => option.value === currentPort)) {
      options = [{ label: currentPort, value: currentPort }, ...options];
    }

    return options;
  });

  protected readonly creatingPortOptions$ = this.api.query('fc.fc_host.query').pipe(
    map((hosts) => hosts.map((host) => ({
      label: `${host.alias}/${host.npiv + 1}`,
      value: host.id,
    } as Option))),
  );
}
