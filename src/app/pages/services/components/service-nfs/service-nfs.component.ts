import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, computed, signal, inject, DestroyRef,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  disabled, form, hidden, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { CallResponse } from '@truenas/api-client';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import {
  catchError, Observable, of,
} from 'rxjs';
import { map } from 'rxjs/operators';
import { NfsProtocol, nfsProtocolLabels } from 'app/enums/nfs-protocol.enum';
import { Role } from 'app/enums/role.enum';
import { RdmaProtocolName } from 'app/enums/service-name.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextServiceNfs } from 'app/helptext/services/components/service-nfs';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { optionTestIdByValue } from 'app/modules/forms/ix-forms/constants/tn-select-option-test-id.constant';
import { LicensedFeatureComponent } from 'app/modules/forms/licensed-feature/licensed-feature.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { requiredList, validateRange } from 'app/modules/forms/signal-forms/signal-validators';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  serviceConfigSavedMessage,
} from 'app/pages/services/components/service-config-forms.constants';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

/**
 * The form's own value shape, which is NOT the `nfs.config` entry: `servers_auto` is a UI-only field
 * (mapped from `managed_nfsd` and dropped in {@link ServiceNfsComponent.handleSubmit}).
 */
interface NfsFormModel {
  allow_nonroot: boolean;
  bindip: string[];
  servers_auto: boolean;
  servers: number | null;
  protocols: NfsProtocol[];
  v4_domain: string;
  v4_krb: boolean;
  mountd_port: number | null;
  rpcstatd_port: number | null;
  rpclockd_port: number | null;
  userd_manage_gids: boolean;
  rdma: boolean;
}

const defaultModel: NfsFormModel = {
  allow_nonroot: false,
  bindip: [],
  servers_auto: true,
  servers: null,
  protocols: [NfsProtocol.V3],
  v4_domain: '',
  v4_krb: false,
  mountd_port: null,
  rpcstatd_port: null,
  rpclockd_port: null,
  userd_manage_gids: false,
  rdma: false,
};

@Component({
  selector: 'ix-service-nfs',
  templateUrl: './service-nfs.component.html',
  styleUrls: ['./service-nfs.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnInputComponent,
    IxFormComponent,
    LicensedFeatureComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class ServiceNfsComponent extends IxFormHostForm<boolean, NfsFormModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private destroyRef = inject(DestroyRef);
  private serverErrors = inject(SignalFormErrors);

  protected readonly InputType = InputType;

  private readonly model = signal<NfsFormModel>({ ...defaultModel });

  /** False once `rdma.capable_protocols` says NFS cannot run over RDMA here; a failed check leaves it on. */
  protected readonly isRdmaCapable = signal(true);

  /** The protocols the config was loaded with, so {@link handleSubmit} can tell a user change from the load. */
  private readonly loadedProtocols = signal<NfsProtocol[] | null>(null);

  protected readonly isNfs4Enabled = computed(() => this.model().protocols.includes(NfsProtocol.V4));

  /**
   * Every field stays in the payload (`allValues`), disabled ones included: the NFSv4 fields are only
   * locked while NFSv4 is off, and RDMA while the system can't do it. The thread count is hidden, so it
   * neither shows nor blocks Save, while the server calculates it.
   */
  protected readonly form = form(this.model, (path) => {
    hidden(path.servers, { when: ({ valueOf }) => valueOf(path.servers_auto) });
    required(path.servers);
    validateRange(path.servers, 1, 256);

    requiredList(path.protocols);
    disabled(path.v4_domain, { when: () => !this.isNfs4Enabled() });
    disabled(path.v4_krb, { when: () => !this.isNfs4Enabled() });

    validateRange(path.mountd_port, 1, 65535);
    validateRange(path.rpcstatd_port, 1, 65535);
    validateRange(path.rpclockd_port, 1, 65535);

    disabled(path.rdma, { when: () => !this.isRdmaCapable() });

    this.serverErrors.apply(path);
  });

  readonly tooltips = {
    allow_nonroot: helptextServiceNfs.allowNonrootTooltip,
    bindip: helptextServiceNfs.bindipTooltip,
    servers: helptextServiceNfs.serversTooltip,
    servers_auto: helptextServiceNfs.serversAutoTooltip,
    v4_domain: helptextServiceNfs.v4DomainTooltip,
    protocols: helptextServiceNfs.protocolsTooltip,
    v4_krb: helptextServiceNfs.v4KrbTooltip,
    mountd_port: helptextServiceNfs.mountdPortTooltip,
    rpcstatd_port: helptextServiceNfs.rpcstatdPortTooltip,
    rpclockd_port: helptextServiceNfs.rpclockdPortTooltip,
    userd_manage_gids: helptextServiceNfs.userdManageGids,
    rdma: helptextServiceNfs.rdmaTooltip,
  };

  /**
   * The addresses the saved config binds to, captured by the gated `nfs.config` load. Folded into
   * the choice list below because `nfs.bindip_choices` only offers addresses the system currently
   * has: one the config still binds to but that has since gone away would otherwise be missing from
   * the options and silently dropped from the select.
   */
  private readonly configuredBindIps = signal<string[]>([]);

  private readonly availableBindIps = toSignal(
    this.api.call('nfs.bindip_choices').pipe(
      choicesToOptions(),
      map((options) => options.map((option) => String(option.value))),
      // Fails soft, like the RDMA check: `toSignal` latches an error and re-throws it on
      // every read, and this one is read from `ipChoices()` during template evaluation — so an
      // uncaught failure would take down the whole form render instead of emptying one select.
      // The configured addresses still reach the options through `configuredBindIps`.
      catchError(() => of([] as string[])),
    ),
    { initialValue: [] as string[] },
  );

  protected readonly ipChoices = computed(() => {
    return [...new Set([...this.configuredBindIps(), ...this.availableBindIps()])]
      .map((value) => ({ label: value, value }));
  });

  readonly protocolOptions$ = of(mapToOptions(nfsProtocolLabels, this.translate));
  /** `option-protocols-nfsv3`, from `NFSV3`; the `NFSv3` label would give `nf-sv3`. */
  protected readonly protocolOptionTestId = optionTestIdByValue;
  readonly requiredRoles = [Role.SharingNfsWrite, Role.SharingWrite];

  ngOnInit(): void {
    // Only `nfs.config` gates the form: it is what populates the controls, so its failure is what
    // leaves them on defaults the user must not save. RDMA availability merely enriches the UI and
    // fails soft below — folding it into the same load would let an `rdma.capable_protocols`
    // hiccup disable Save over a form that actually holds the real configuration.
    this.loadFormConfig(this.api.call('nfs.config'), (config) => this.applyConfig(config));

    this.checkForRdmaSupport().pipe(
      // RDMA already defaults to disabled, so a failure just leaves it there.
      this.errorHandler.withErrorHandler(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();
  }

  protected handleSubmit = ({ allValues }: FormSubmitEvent<NfsFormModel>): SubmitResult => {
    const { servers_auto: serversAuto, ...params } = allValues;
    // Turning NFSv4 off blanks its domain; a config that was loaded without NFSv4 keeps the one it has.
    const hasDroppedNfs4 = !params.protocols.includes(NfsProtocol.V4)
      && Boolean(this.loadedProtocols()?.includes(NfsProtocol.V4));

    return {
      request$: this.api.call('nfs.update', [{
        ...params,
        v4_domain: hasDroppedNfs4 ? '' : params.v4_domain,
        servers: serversAuto ? null : params.servers,
      }]),
      successMessage: this.translate.instant(serviceConfigSavedMessage),
    };
  };

  /**
   * Idempotent, as {@link loadFormConfig} requires: every write is a plain (re-runnable) patch.
   */
  private applyConfig(config: CallResponse<WebUiApiDirectory, 'nfs.config'>): void {
    const bindIps = config.bindip ?? [];
    this.configuredBindIps.set(bindIps);

    // `nfs.config` spells them as the wire literals; the model holds the UI's enum of the same values.
    const protocols = config.protocols as NfsProtocol[];
    this.loadedProtocols.set(protocols);
    this.model.set(patchModelValue({ ...defaultModel }, {
      ...config,
      protocols,
      bindip: bindIps,
      // A field whose value is `undefined` has no field tree node, so the flag is always a boolean.
      servers_auto: Boolean(config.managed_nfsd),
    }));
  }

  private checkForRdmaSupport(): Observable<void> {
    // `rdma.capable_protocols` already accounts for the RDMA entitlement, so it decides this
    // alone. It used to be qualified by product type, which is not a licensing signal.
    return this.api.call('rdma.capable_protocols').pipe(
      map((capableProtocols): void => {
        this.isRdmaCapable.set(capableProtocols.includes(RdmaProtocolName.Nfs));
        return undefined;
      }),
    );
  }
}
