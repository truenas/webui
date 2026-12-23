import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { form, required } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType,
  TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { switchMap } from 'rxjs';
import { distinctUntilChanged, map, shareReplay } from 'rxjs/operators';
import { NvmeOfTransportType, nvmeOfTransportTypeLabels } from 'app/enums/nvme-of.enum';
import { Role } from 'app/enums/role.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextNvmeOf } from 'app/helptext/sharing/nvme-of/nvme-of';
import { NvmeOfPort, toNvmeOfPort, toNvmeOfPortCreateArgs } from 'app/interfaces/nvme-of.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { TranslatedString } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { NvmeOfService } from 'app/pages/sharing/nvme-of/services/nvme-of.service';

interface PortFormModel {
  addr_trtype: NvmeOfTransportType;
  /** A number for TCP and RDMA; Fibre Channel takes free text. */
  addr_trsvcid: number | string | null;
  addr_traddr: string;
}

@Component({
  selector: 'ix-port-form',
  templateUrl: './port-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class PortFormComponent extends IxFormHostForm<NvmeOfPort | null, PortFormModel> implements OnInit {
  private api = inject(ApiService);
  private nvmeOfService = inject(NvmeOfService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  /** Edit data supplied by a `<tn-side-panel>` host. */
  readonly port = input<NvmeOfPort | undefined>(undefined);

  // Captured on a successful submit so the inherited `closed` can hand the created/updated record
  // back to the side-panel host (and through it to the add-port picker).
  private createdRecord: NvmeOfPort | null = null;

  protected readonly InputType = InputType;

  private existingPort = signal<NvmeOfPort | null>(null);

  protected isNew = computed(() => !this.existingPort());

  protected types$ = this.nvmeOfService.getSupportedTransports().pipe(
    map((supportedTransports) => {
      const allOptions = mapToOptions(nvmeOfTransportTypeLabels, this.translate);

      return allOptions.filter((option) => supportedTransports.includes(option.value));
    }),
  );

  protected readonly helptext = helptextNvmeOf;

  readonly requiredRoles = [Role.SharingNvmeTargetWrite];

  private readonly model = signal<PortFormModel>({
    addr_trtype: NvmeOfTransportType.Tcp,
    addr_trsvcid: null,
    addr_traddr: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.addr_traddr);
    this.serverErrors.apply(path);
  });

  /** The addresses on offer depend on the transport, so they are asked for again when it changes. */
  protected addresses$ = toObservable(computed(() => this.model().addr_trtype)).pipe(
    distinctUntilChanged(),
    switchMap((type) => {
      return this.api.call('nvmet.port.transport_address_choices', [type]);
    }),
    choicesToOptions(),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  protected readonly isTcp = computed(() => this.model().addr_trtype === NvmeOfTransportType.Tcp);
  protected readonly isFibreChannel = computed(() => this.model().addr_trtype === NvmeOfTransportType.FibreChannel);
  protected readonly portPlaceholder = computed(() => (this.isFibreChannel() ? '' : '4420') as TranslatedString);

  protected onFormClosed(): void {
    this.closed.emit(this.createdRecord);
  }

  ngOnInit(): void {
    const existingPort = this.port();

    if (existingPort) {
      this.existingPort.set(existingPort);

      this.model.set(patchModelValue(this.model(), toFormModel(existingPort)));
      this.form().reset();
    }
  }

  protected handleSubmit = (): SubmitResult => {
    const payload = { ...this.model() };

    // Use default port 4420 if no port was specified (only for TCP/RDMA, not for Fibre Channel)
    if (!payload.addr_trsvcid && !this.isFibreChannel()) {
      payload.addr_trsvcid = 4420;
    }

    const request$ = (this.isNew()
      ? this.api.call('nvmet.port.create', [toNvmeOfPortCreateArgs(payload)])
      : this.api.call('nvmet.port.update', [this.existingPort().id, toNvmeOfPortCreateArgs(payload)])
    ).pipe(map(toNvmeOfPort));

    return {
      request$,
      successMessage: this.isNew()
        ? this.translate.instant('Port added')
        : this.translate.instant('Port updated'),
      onSuccess: (record) => {
        this.createdRecord = record as NvmeOfPort;
      },
    };
  };
}
