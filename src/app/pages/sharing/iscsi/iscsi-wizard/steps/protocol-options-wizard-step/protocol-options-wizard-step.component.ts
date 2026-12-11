import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, input, inject, DestroyRef,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  applyEach, disabled, FieldTree, required, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnChipInputComponent, TnFormFieldComponent, TnFormListComponent, TnFormListItemComponent, TnSelectComponent,
} from '@truenas/ui-components';
import {
  map, of, switchMap,
} from 'rxjs';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { helptextIscsi } from 'app/helptext/sharing';
import { newOption, Option } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import {
  FcMpioInfoBannerComponent,
} from 'app/pages/sharing/iscsi/fibre-channel-ports/fc-mpio-info-banner/fc-mpio-info-banner.component';
import {
  FcPortItemControlsComponent, fcPortRowSchema, newFcPortRow,
} from 'app/pages/sharing/iscsi/fibre-channel-ports/fc-port-item-controls/fc-port-item-controls.component';
import { IscsiWizardOptionsModel } from 'app/pages/sharing/iscsi/iscsi-wizard/iscsi-wizard.model';
import { IscsiService } from 'app/services/iscsi.service';

export interface ProtocolOptionsSchemaContext {
  /** Whether the new target is in iSCSI mode (a portal and initiators) rather than Fibre Channel (ports). */
  isIscsiMode: () => boolean;
}

/**
 * The rules of the Protocol Options step, applied by the wizard: `apply(path.options, ...)`. Only the fields of
 * the target's mode are enabled, and the listen addresses only for a new portal, as the Reactive step did.
 */
export function protocolOptionsStepSchema(
  path: SchemaPathTree<IscsiWizardOptionsModel>,
  context: ProtocolOptionsSchemaContext,
): void {
  disabled(path.portal, { when: () => !context.isIscsiMode() });
  required(path.portal);
  disabled(path.initiators, { when: () => !context.isIscsiMode() });

  disabled(path.listen, {
    when: ({ valueOf }) => !context.isIscsiMode() || valueOf(path.portal) !== newOption,
  });
  requiredList(path.listen);
  applyEach(path.listen, (row) => required(row.ip));

  disabled(path.fcPorts, { when: () => context.isIscsiMode() });
  applyEach(path.fcPorts, fcPortRowSchema);
}

@Component({
  selector: 'ix-protocol-options-wizard-step',
  templateUrl: './protocol-options-wizard-step.component.html',
  styleUrls: ['./protocol-options-wizard-step.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFormListComponent,
    TnFormListItemComponent,
    signalFormImports,
    TnFormFieldComponent,
    TnSelectComponent,
    TnChipInputComponent,
    FcPortItemControlsComponent,
    FcMpioInfoBannerComponent,
    TranslateModule,
    AsyncPipe,
  ],
})
export class ProtocolOptionsWizardStepComponent {
  private iscsiService = inject(IscsiService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  /** The wizard's `options` group. Its rules are {@link protocolOptionsStepSchema}. */
  readonly form = input.required<FieldTree<IscsiWizardOptionsModel>>();
  readonly isFibreChannelMode = input(false);
  /** For each FC row, the physical ports the other rows already use. */
  readonly usedPhysicalPortsByIndex = input.required<string[][]>();
  readonly availablePorts = input.required<string[]>();

  readonly helptextSharingIscsi = helptextIscsi;

  readonly portalOptions$ = this.iscsiService.listPortals().pipe(
    map((portals) => {
      return portals.map((portal) => {
        const ips = portal.listen.map((ip) => ip.ip).join(', ');
        return {
          label: `${portal.tag} (${ips})`,
          value: portal.id,
        };
      });
    }),
    // `value` mixes the numeric portal ids with the `newOption` string sentinel, so the
    // tn-select option type must span both (a bare `Option<number>[]` would reject the sentinel).
    switchMap((options) => of<Option<string | number>[]>([
      { label: this.translate.instant('Create New'), value: newOption },
      ...options,
    ])),
    takeUntilDestroyed(this.destroyRef),
  );

  readonly addressOptions$ = this.iscsiService.getIpChoices().pipe(
    choicesToOptions(),
    takeUntilDestroyed(this.destroyRef),
  );

  protected readonly isNewPortal = computed(() => !this.form().listen().disabled());

  protected addAddress(): void {
    this.form().listen().value.update((rows) => [...rows, { ip: '' }]);
  }

  protected removeAddress(index: number): void {
    this.form().listen().value.update((rows) => rows.filter((_, i) => i !== index));
  }

  protected addFcPort(): void {
    this.form().fcPorts().value.update((rows) => [...rows, newFcPortRow()]);
  }

  protected deleteFcPort(index: number): void {
    this.form().fcPorts().value.update((rows) => rows.filter((_, i) => i !== index));
  }
}
