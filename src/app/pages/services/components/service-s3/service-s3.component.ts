import {
  ChangeDetectionStrategy, Component, OnInit, effect, inject, signal, untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { applyEach, disabled, form, required } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormListComponent, TnFormListItemComponent,
  TnFormSectionComponent, TnInputComponent, TnSelectComponent, type TnSelectOption, TnFilePickerComponent,
} from '@truenas/ui-components';
import { combineLatest, map, shareReplay } from 'rxjs';
import { emptyRootNode } from 'app/constants/basic-root-nodes.constant';
import {
  PremiumFeatureDirective,
} from 'app/directives/premium-feature/premium-feature.directive';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { Role } from 'app/enums/role.enum';
import {
  S3AuditMode,
  S3AuditOverflow,
  S3LogLevel,
  S3TlsVersion,
  s3AuditAll,
  s3AuditModeLabels,
  s3AuditOverflowLabels,
  s3LogLevelLabels,
  s3TlsVersionLabels,
} from 'app/enums/s3.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextSharingS3 } from 'app/helptext/sharing';
import {
  S3Config, S3ConfigUpdate, S3GrantEntry, S3Listener, toS3GrantArgs,
} from 'app/interfaces/s3.interface';
import {
  WithManageCertificatesLinkComponent,
} from 'app/modules/forms/controls/with-manage-certificates-link/with-manage-certificates-link.component';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { validateRange } from 'app/modules/forms/signal-forms/signal-validators';
import { ApiService } from 'app/modules/websocket/api.service';
import { serviceConfigSavedMessage } from 'app/pages/services/components/service-config-forms.constants';
import {
  S3GrantRow, s3GrantRowRules, s3GrantRowsToGrants, toS3GrantRow,
} from 'app/pages/sharing/s3/s3-grants-list/s3-grant-row';
import {
  S3GrantsFieldListComponent,
} from 'app/pages/sharing/s3/s3-grants-list/s3-grants-field-list.component';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { EntitlementsService } from 'app/services/entitlements.service';
import { SystemGeneralService } from 'app/services/system-general.service';

interface S3ListenerRow {
  address: string;
  port: number | null;
  tls: boolean;
}

/** The form's own value shape, which is NOT the `s3.update` payload: audit and grants are reshaped on save. */
interface S3ServiceFormModel {
  require_tls: boolean;
  tls_min_version: S3TlsVersion;
  listeners: S3ListenerRow[];
  certificate: number | null;
  servers: number | null;
  region: string;
  log_level: S3LogLevel;
  // Optional: empty refuses S3 protocol CreateBucket requests.
  managed_root_dataset: string;
  global_grants: S3GrantRow[];
  default_audit_mode: S3AuditMode;
  default_audit_actions: string[];
  default_audit_overflow: S3AuditOverflow;
}

const defaultPort = 9000;

const defaultModel: S3ServiceFormModel = {
  require_tls: true,
  tls_min_version: S3TlsVersion.Tls12,
  listeners: [],
  certificate: null,
  servers: 1,
  region: '',
  log_level: S3LogLevel.Notice,
  managed_root_dataset: '',
  global_grants: [],
  default_audit_mode: S3AuditMode.None,
  default_audit_actions: [],
  default_audit_overflow: S3AuditOverflow.Drop,
};

type S3DefaultAudit = NonNullable<S3ConfigUpdate['default_audit']>;

@Component({
  selector: 'ix-service-s3',
  templateUrl: './service-s3.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    PremiumFeatureDirective,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnFormListComponent,
    TnFormListItemComponent,
    WithManageCertificatesLinkComponent,
    S3GrantsFieldListComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class ServiceS3Component extends IxFormHostForm<boolean, S3ServiceFormModel> implements OnInit {
  private api = inject(ApiService);
  private serverErrors = inject(SignalFormErrors);
  private translate = inject(TranslateService);
  private entitlements = inject(EntitlementsService);
  private systemGeneralService = inject(SystemGeneralService);
  private datasetService = inject(DatasetService);

  protected readonly requiredRoles = [Role.SharingS3Write, Role.SharingWrite];
  protected readonly helptext = helptextSharingS3;
  protected readonly InputType = InputType;
  protected readonly S3AuditMode = S3AuditMode;

  /**
   * Auditing is a licensed feature, decided by middleware's entitlement engine rather than by
   * the chassis: `S3_AUDIT` is a key-only rule, so an appliance and a community system with the
   * same key are both entitled.
   */
  protected readonly hasAudit = this.entitlements.entitledStrictly(EntitlementFeature.S3Audit);

  private readonly model = signal<S3ServiceFormModel>(structuredClone(defaultModel));

  protected readonly form = form(this.model, (path) => {
    required(path.tls_min_version);
    applyEach(path.listeners, (row) => {
      required(row.address);
      required(row.port);
      validateRange(row.port, 1, 65535);
      // Held on, not dropped: `requireTlsOnListeners` keeps every row's value true meanwhile.
      disabled(row.tls, { when: ({ valueOf }) => valueOf(path.require_tls) });
    });
    required(path.servers);
    validateRange(path.servers, 1, 12);
    required(path.log_level);
    applyEach(path.global_grants, s3GrantRowRules);
    this.serverErrors.apply(path);
  });

  protected readonly treeNodeProvider = this.datasetService.getDatasetNodeProvider();
  protected readonly emptyRootNode = [emptyRootNode];

  /**
   * Loaded once and shared between the form population and the listener address options.
   */
  private readonly config$ = this.api.call('s3.config').pipe(shareReplay({ bufferSize: 1, refCount: false }));

  protected readonly certificateOptions = toSignal(
    this.systemGeneralService.getCertificates().pipe(
      map((certificates): TnSelectOption<number | null>[] => [
        { label: this.translate.instant('Use UI certificate'), value: null },
        ...certificates.map((certificate) => ({ label: certificate.name, value: certificate.id })),
      ]),
    ),
    { initialValue: [] as TnSelectOption<number | null>[] },
  );

  protected readonly logLevelOptions = mapToOptions(s3LogLevelLabels, this.translate);
  protected readonly tlsVersionOptions = mapToOptions(s3TlsVersionLabels, this.translate);
  protected readonly auditOverflowOptions = mapToOptions(s3AuditOverflowLabels, this.translate);
  protected readonly auditActionOptions = toSignal(
    this.api.call('sharing.s3.audit_choices').pipe(choicesToOptions()),
    { initialValue: [] },
  );

  /**
   * The service default has no "inherit" to fall back on: an empty mask audits nothing.
   */
  protected readonly auditModeOptions = mapToOptions(s3AuditModeLabels, this.translate)
    .filter((option) => option.value !== S3AuditMode.Inherit);

  /**
   * Addresses currently configured stay selectable even if they are no longer offered, so an
   * existing listener is not silently dropped from the form.
   */
  protected readonly addressOptions = toSignal(
    combineLatest([
      this.api.call('s3.bindip_choices').pipe(choicesToOptions()),
      this.config$,
    ]).pipe(
      map(([options, config]): TnSelectOption<string>[] => {
        return [
          ...new Set<string>([
            ...(config.listeners ?? []).map((listener) => listener.address),
            ...options.map((option) => String(option.value)),
          ]),
        ].map((value) => ({ label: value, value }));
      }),
    ),
    { initialValue: [] as TnSelectOption<string>[] },
  );

  constructor() {
    super();
    effect(() => {
      const model = this.model();
      untracked(() => this.requireTlsOnListeners(model));
    });
  }

  ngOnInit(): void {
    this.loadFormConfig(this.config$, (config) => this.patchConfig(config));
  }

  protected addListener(): void {
    this.model.update((model) => ({
      ...model,
      listeners: [...model.listeners, { address: '', port: defaultPort, tls: true }],
    }));
  }

  protected removeListener(index: number): void {
    this.model.update((model) => ({ ...model, listeners: model.listeners.filter((_, i) => i !== index) }));
  }

  protected handleSubmit = (): SubmitResult => {
    const values = this.model();
    const update: S3ConfigUpdate = {
      require_tls: values.require_tls,
      tls_min_version: values.tls_min_version,
      listeners: values.listeners.map(({ address, port, tls }): S3Listener => ({ address, port: port as number, tls })),
      certificate: values.certificate,
      servers: values.servers,
      region: values.region,
      log_level: values.log_level,
      managed_root_dataset: values.managed_root_dataset,
      global_grants: toS3GrantArgs(s3GrantRowsToGrants(values.global_grants)),
      // Omitted rather than sent as the form's defaults when the appliance has no key:
      // middleware rejects audit settings it is not entitled to, and the controls the user saw
      // were inert, so nothing on screen was theirs to send. Only an outright denial omits it:
      // `undefined` is the map still loading, and the fields are live on screen meanwhile, so
      // dropping them then would silently discard what the user typed.
      ...(this.hasAudit() !== false
        ? {
            default_audit: this.formToAuditMask(values.default_audit_mode, values.default_audit_actions),
            default_audit_overflow: values.default_audit_overflow,
          }
        : {}),
    };

    return {
      request$: this.api.call('s3.update', [update]),
      successMessage: this.translate.instant(serviceConfigSavedMessage),
    };
  };

  /**
   * `s3.config` spells its enums as the wire literals, where the model and the grant rows hold the UI's
   * enums of the same values, and leaves the fields middleware defaults optional. Replayed whole on retry.
   */
  private patchConfig(config: S3Config): void {
    const [auditMode, auditActions] = this.auditMaskToForm(config.default_audit ?? []);
    this.model.set({
      require_tls: config.require_tls ?? defaultModel.require_tls,
      tls_min_version: config.tls_min_version ?? defaultModel.tls_min_version,
      listeners: (config.listeners ?? []).map(({ address, port, tls }) => ({ address, port, tls })),
      certificate: config.certificate ?? null,
      servers: config.servers ?? defaultModel.servers,
      region: config.region ?? '',
      log_level: (config.log_level ?? defaultModel.log_level) as S3LogLevel,
      managed_root_dataset: config.managed_root_dataset ?? '',
      global_grants: (config.global_grants ?? []).map((grant) => toS3GrantRow(grant as S3GrantEntry)),
      default_audit_mode: auditMode,
      default_audit_actions: auditActions,
      default_audit_overflow: (config.default_audit_overflow ?? defaultModel.default_audit_overflow) as S3AuditOverflow,
    });
  }

  /**
   * Middleware refuses a plaintext listener while TLS is required, so turning the requirement on turns TLS on for
   * every row. Turning it off leaves the rows as they are.
   */
  private requireTlsOnListeners(model: S3ServiceFormModel): void {
    if (!model.require_tls || model.listeners.every((listener) => listener.tls)) {
      return;
    }
    this.model.set({
      ...model,
      listeners: model.listeners.map((listener) => ({ ...listener, tls: true })),
    });
  }

  private auditMaskToForm(mask: S3DefaultAudit): [S3AuditMode, string[]] {
    if (mask === s3AuditAll) {
      return [S3AuditMode.All, []];
    }
    if (!mask.length) {
      return [S3AuditMode.None, []];
    }
    return [S3AuditMode.Selected, mask];
  }

  /** The selected actions are offered by `sharing.s3.audit_choices`, so they are the wire's names. */
  private formToAuditMask(mode: S3AuditMode, actions: string[]): S3DefaultAudit {
    switch (mode) {
      case S3AuditMode.All:
        return s3AuditAll;
      case S3AuditMode.Selected:
        return actions as Exclude<S3DefaultAudit, typeof s3AuditAll>;
      default:
        return [];
    }
  }
}
