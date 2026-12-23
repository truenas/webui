import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FieldTree, pattern, required, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
  TnStepperNextDirective,
  TnStepperPreviousDirective,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { macAddressInvalidMessage, macAddressRegex } from 'app/constants/mac-address.constant';
import { VmNicType, vmNicTypeLabels } from 'app/enums/vm.enum';
import { nicChoicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextVmWizard } from 'app/helptext/vm/vm-wizard/vm-wizard';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { VmWizardNicModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

/** The rules of the Network Interface step, applied by the wizard: `apply(path.nic, networkInterfaceStepSchema)`. */
export function networkInterfaceStepSchema(path: SchemaPathTree<VmWizardNicModel>): void {
  const translate = inject(TranslateService);

  required(path.nic_type);
  pattern(path.nic_mac, macAddressRegex, { message: translate.instant(macAddressInvalidMessage) });
  required(path.nic_attach);
}

@Component({
  selector: 'ix-network-interface-step',
  templateUrl: './network-interface-step.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnSelectComponent,
    TnInputComponent,
    TnCheckboxComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperPreviousDirective,
    TnStepperNextDirective,
    TranslateModule,
  ],
})
export class NetworkInterfaceStepComponent implements OnInit, SummaryProvider {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private errorHandler = inject(ErrorHandlerService);
  private destroyRef = inject(DestroyRef);

  /** The wizard's `nic` group. Its rules are {@link networkInterfaceStepSchema}. */
  readonly form = input.required<FieldTree<VmWizardNicModel>>();

  readonly helptext = helptextVmWizard;
  readonly nicTypeOptions$ = of(mapToOptions(vmNicTypeLabels, this.translate));
  readonly nicAttachOptions$ = this.api.call('vm.device.nic_attach_choices').pipe(nicChoicesToOptions());

  protected readonly isVirtio = computed(() => this.form().nic_type().value() === VmNicType.Virtio);

  ngOnInit(): void {
    this.generateRandomMac();
  }

  getSummary(): SummarySection {
    const values = this.form()().value();
    const nicTypeLabel = values.nic_type ? vmNicTypeLabels.get(values.nic_type) || '' : '';
    const typeLabel = nicTypeLabel ? this.translate.instant(nicTypeLabel) : '';
    return [
      {
        label: this.translate.instant('NIC'),
        value: `${typeLabel} (${values.nic_attach})`,
      },
    ];
  }

  private generateRandomMac(): void {
    this.api.call('vm.random_mac')
      .pipe(
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((mac) => {
        this.form().nic_mac().value.set(mac);
      });
  }
}
