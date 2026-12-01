import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal,
} from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { CallParams } from '@truenas/api-client';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent, TnSelectComponent, TnFilePickerComponent,
} from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { invertUmask } from 'app/helpers/mode.helper';
import { idNameArrayToOptions } from 'app/helpers/operators/options.operators';
import { helptextServiceFtp } from 'app/helptext/services/components/service-ftp';
import { IxPermissionsComponent } from 'app/modules/forms/controls/ix-permissions/ix-permissions.component';
import { WithManageCertificatesLinkComponent } from 'app/modules/forms/controls/with-manage-certificates-link/with-manage-certificates-link.component';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { validateRange } from 'app/modules/forms/signal-forms/signal-validators';
import {
  advancedModeFooterAction, SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { ignoreTranslation, translateOptions } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  serviceConfigSavedMessage,
} from 'app/pages/services/components/service-config-forms.constants';
import { FilesystemService } from 'app/services/filesystem.service';
import { SystemGeneralService } from 'app/services/system-general.service';

type FtpTlsPolicy = NonNullable<CallParams<WebUiApiDirectory, 'ftp.update'>[0]['tls_policy']>;

/**
 * The form's own value shape, which is NOT the `ftp.update` payload: `filemask`/`dirmask` hold
 * pre-{@link invertUmask} values and the bandwidth fields are in bytes where the API takes KB
 * (all reshaped in {@link ServiceFtpComponent.handleSubmit}).
 */
interface FtpFormModel {
  port: number | null;
  clients: number | null;
  ipconnections: number | null;
  loginattempt: number | null;
  timeout_notransfer: number | null;
  timeout: number | null;
  ssltls_certificate: number | null;
  defaultroot: boolean;
  onlyanonymous: boolean;
  anonpath: string;
  onlylocal: boolean;
  ident: boolean;
  filemask: string;
  dirmask: string;
  tls: boolean;
  tls_policy: FtpTlsPolicy;
  tls_opt_allow_client_renegotiations: boolean;
  tls_opt_allow_dot_login: boolean;
  tls_opt_allow_per_user: boolean;
  tls_opt_common_name_required: boolean;
  tls_opt_enable_diags: boolean;
  tls_opt_export_cert_data: boolean;
  tls_opt_no_empty_fragments: boolean;
  tls_opt_no_session_reuse_required: boolean;
  tls_opt_stdenvvars: boolean;
  tls_opt_dns_name_required: boolean;
  tls_opt_ip_address_required: boolean;
  localuserbw: number | null;
  localuserdlbw: number | null;
  anonuserbw: number | null;
  anonuserdlbw: number | null;
  passiveportsmin: number | null;
  passiveportsmax: number | null;
  fxp: boolean;
  resume: boolean;
  reversedns: boolean;
  masqaddress: string;
  banner: string;
  options: string;
}

const defaultModel: FtpFormModel = {
  port: null,
  clients: null,
  ipconnections: null,
  loginattempt: null,
  timeout_notransfer: null,
  timeout: null,
  ssltls_certificate: null,
  defaultroot: false,
  onlyanonymous: false,
  anonpath: '',
  onlylocal: false,
  ident: false,
  filemask: '',
  dirmask: '',
  tls: false,
  tls_policy: '' as FtpTlsPolicy,
  tls_opt_allow_client_renegotiations: false,
  tls_opt_allow_dot_login: false,
  tls_opt_allow_per_user: false,
  tls_opt_common_name_required: false,
  tls_opt_enable_diags: false,
  tls_opt_export_cert_data: false,
  tls_opt_no_empty_fragments: false,
  tls_opt_no_session_reuse_required: false,
  tls_opt_stdenvvars: false,
  tls_opt_dns_name_required: false,
  tls_opt_ip_address_required: false,
  localuserbw: null,
  localuserdlbw: null,
  anonuserbw: null,
  anonuserdlbw: null,
  passiveportsmin: null,
  passiveportsmax: null,
  fxp: false,
  resume: false,
  reversedns: false,
  masqaddress: '',
  banner: '',
  options: '',
};

@Component({
  selector: 'ix-service-ftp',
  templateUrl: './service-ftp.component.html',
  styleUrls: ['./service-ftp.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    IxFormComponent,
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    IxPermissionsComponent,
    WithManageCertificatesLinkComponent,
    TnSelectComponent,
    TranslateModule,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class ServiceFtpComponent extends IxFormHostForm<boolean, FtpFormModel> implements OnInit {
  private api = inject(ApiService);
  private systemGeneralService = inject(SystemGeneralService);
  private filesystemService = inject(FilesystemService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  readonly requiredRoles = [Role.SharingFtpWrite];
  protected readonly InputType = InputType;

  protected readonly isAdvancedMode = signal(false);

  private readonly model = signal<FtpFormModel>({ ...defaultModel });

  /**
   * Fields the Basic view leaves out are still sent: the payload is the whole model, as it always
   * was, so nothing here is `hidden()`. Middleware refuses TLS without a certificate, so the
   * certificate is required while TLS is on — that blocks Save in Basic mode too.
   */
  protected readonly form = form(this.model, (path) => {
    required(path.port);
    validateRange(path.port, 1, 65535);
    required(path.clients);
    validateRange(path.clients, 1, 10000);
    required(path.ipconnections);
    validateRange(path.ipconnections, 0, 1000);
    required(path.loginattempt);
    validateRange(path.loginattempt, 0, 1000);
    required(path.timeout_notransfer);
    validateRange(path.timeout_notransfer, 0, 10000);
    required(path.timeout);
    validateRange(path.timeout, 0, 10000);

    required(path.ssltls_certificate, { when: ({ valueOf }) => valueOf(path.tls) });

    required(path.localuserbw);
    required(path.localuserdlbw);
    required(path.anonuserbw);
    required(path.anonuserdlbw);
    required(path.passiveportsmin);
    validateRange(path.passiveportsmin, 0, 65535);
    required(path.passiveportsmax);
    validateRange(path.passiveportsmax, 0, 65535);

    this.serverErrors.apply(path);
  });

  readonly helptext = helptextServiceFtp;

  readonly certificates$ = this.systemGeneralService.getCertificates().pipe(idNameArrayToOptions());
  // tn-select does not translate option labels, so translate up-front.
  readonly tlsPolicyOptions = translateOptions(this.translate, helptextServiceFtp.tlsPolicyOptions);

  readonly treeNodeProvider = this.filesystemService.getFilesystemNodeProvider();

  protected readonly isAnonymousLoginAllowed = computed(() => this.model().onlyanonymous);
  protected readonly isTlsEnabled = computed(() => this.model().tls);

  /** Turning TLS off clears the certificate, so turning it back on asks for one again. */
  private readonly clearCertificateWithoutTls = effect(() => {
    const { tls, ssltls_certificate: certificate } = this.model();
    if (!tls && certificate !== null) {
      this.model.update((model) => ({ ...model, ssltls_certificate: null }));
    }
  });

  /** The Advanced/Basic toggle rendered in the `<tn-side-panel>` footer (before Save). */
  private readonly advancedToggle = advancedModeFooterAction(this.isAdvancedMode);

  get footerActions(): SidePanelFooterAction[] {
    return this.advancedToggle();
  }

  ngOnInit(): void {
    this.loadConfig();
  }

  protected handleSubmit = ({ allValues }: FormSubmitEvent<FtpFormModel>): SubmitResult => {
    const values = {
      ...allValues,
      filemask: invertUmask(allValues.filemask),
      dirmask: invertUmask(allValues.dirmask),
      localuserbw: this.convertByteToKbyte(Number(allValues.localuserbw)),
      localuserdlbw: this.convertByteToKbyte(Number(allValues.localuserdlbw)),
      anonuserbw: this.convertByteToKbyte(Number(allValues.anonuserbw)),
      anonuserdlbw: this.convertByteToKbyte(Number(allValues.anonuserdlbw)),
    };

    return {
      request$: this.api.call('ftp.update', [values]),
      successMessage: this.translate.instant(serviceConfigSavedMessage),
    };
  };

  private loadConfig(): void {
    this.loadFormConfig(this.api.call('ftp.config'), (config) => {
      this.model.set(patchModelValue({ ...defaultModel }, {
        ...config,
        // Cleared up front too, not only by the effect, so the baseline already holds it.
        ssltls_certificate: config.tls ? config.ssltls_certificate : null,
        filemask: invertUmask(config.filemask),
        dirmask: invertUmask(config.dirmask),
        localuserbw: this.convertKbyteToByte(config.localuserbw),
        localuserdlbw: this.convertKbyteToByte(config.localuserdlbw),
        anonuserbw: this.convertKbyteToByte(config.anonuserbw),
        anonuserdlbw: this.convertKbyteToByte(config.anonuserdlbw),
      }));
    });
  }

  private convertByteToKbyte(bytes: number): number {
    return bytes && bytes < 1024 ? 1 : bytes / 1024;
  }

  private convertKbyteToByte(value: number): number {
    return value * 1024;
  }

  protected readonly ignoreTranslation = ignoreTranslation;
}
