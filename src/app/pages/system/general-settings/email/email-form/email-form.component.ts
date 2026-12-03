import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, OnInit, signal, inject, input,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import {
  disabled, form, hidden, required,
} from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnBannerComponent, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnIconComponent,
  TnInputComponent, TnRadioComponent, TnRadioGroupComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { map, of } from 'rxjs';
import { MailSecurity } from 'app/enums/mail-security.enum';
import { productTypeLabels } from 'app/enums/product-type.enum';
import { Role } from 'app/enums/role.enum';
import { helptextSystemEmail } from 'app/helptext/system/email';
import {
  MailConfig, MailConfigUpdate, MailOauthConfig, MailSendMethod, toMailConfig,
} from 'app/interfaces/mail-config.interface';
import { OauthButtonType } from 'app/modules/buttons/oauth-button/interfaces/oauth-button.interface';
import { OauthButtonComponent } from 'app/modules/buttons/oauth-button/oauth-button.component';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent,
  SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { validateEmail, validateRange } from 'app/modules/forms/signal-forms/signal-validators';
import { SidePanelFooterAction } from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { AppState } from 'app/store';
import { selectProductType } from 'app/store/system-info/system-info.selectors';

interface EmailFormModel {
  fromemail: string;
  fromname: string;
  outgoingserver: string;
  port: number | null;
  security: MailSecurity;
  validate_certificate: boolean;
  smtp: boolean;
  user: string;
  pass: string;
}

@Component({
  selector: 'ix-email-form',
  templateUrl: './email-form.component.html',
  styleUrls: ['./email-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    ReactiveFormsModule,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnRadioGroupComponent,
    TnRadioComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnBannerComponent,
    TnIconComponent,
    OauthButtonComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class EmailFormComponent extends IxFormHostForm<boolean, EmailFormModel> implements OnInit {
  private api = inject(ApiService);
  private dialogService = inject(DialogService);
  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private serverErrors = inject(SignalFormErrors);
  private snackbar = inject(SnackbarService);
  private store$ = inject(Store<AppState>);
  private destroyRef = inject(DestroyRef);

  /** Pre-loaded config supplied by the `<tn-side-panel>` host; absent means load it here. */
  readonly config = input<MailConfig | undefined>(undefined);

  private productType = toSignal(this.store$.select(selectProductType));

  protected readonly InputType = InputType;
  readonly requiredRoles = [Role.AlertWrite];
  private readonly requiredRolesMailWrite = [Role.MailWrite];

  // the save button is rendered by default, but we still need to add the 'Send Test Mail'
  // button to the form, so we have to add that as an extra footer action.
  readonly footerActions: SidePanelFooterAction[] = [{
    label: T('Send Test Mail'),
    testId: 'send-test-mail',
    requiredRoles: this.requiredRolesMailWrite,
    disabled: () => !this.isValid || this.isBusy(),
    onClick: () => this.onSendTestEmailPressed(),
  }];

  private readonly model = signal<EmailFormModel>({
    fromemail: '',
    fromname: '',
    outgoingserver: '',
    port: null,
    security: MailSecurity.Plain,
    validate_certificate: true,
    smtp: false,
    user: '',
    pass: '',
  });

  /**
   * Outside the form model, as it was before signal forms: picking a method is not an unsaved change on its own,
   * and the payload is built per method in `prepareConfigUpdate`.
   */
  protected readonly sendMethodControl = new FormControl(MailSendMethod.Smtp, { nonNullable: true });
  private sendMethod = toSignal(this.sendMethodControl.valueChanges, {
    initialValue: this.sendMethodControl.value,
  });

  protected isSmtp = computed(() => this.sendMethod() === MailSendMethod.Smtp);
  protected hasSmtpAuthentication = computed(() => this.model().smtp);

  /**
   * Middleware that predates `validate_certificate` neither returns it from `mail.config` nor accepts it in
   * `mail.update` ("Extra inputs are not permitted"), so the option is offered only when the loaded config carries it.
   */
  private supportsCertificateValidation = signal(false);

  /**
   * The SMTP fields are hidden for the OAuth methods, which send only the sender. Username and password are
   * hidden, and so left out of the payload, without SMTP authentication.
   */
  protected readonly form = form(this.model, (path) => {
    validateEmail(path.fromemail);
    const unlessSmtp = { when: () => !this.isSmtp() };
    hidden(path.outgoingserver, unlessSmtp);
    hidden(path.port, unlessSmtp);
    hidden(path.security, unlessSmtp);
    hidden(path.smtp, unlessSmtp);
    hidden(path.validate_certificate, unlessSmtp);
    required(path.port, { when: ({ valueOf }) => valueOf(path.smtp) });
    validateRange(path.port, 1, 65535);
    disabled(path.validate_certificate, { when: () => !this.supportsCertificateValidation() });
    hidden(path.user, { when: () => !this.isSmtp() || !this.hasSmtpAuthentication() });
    hidden(path.pass, { when: () => !this.isSmtp() || !this.hasSmtpAuthentication() });
    this.serverErrors.apply(path);
  });

  protected readonly sendMethodOptions = [
    {
      label: helptextSystemEmail.sendMailMethod.smtp.label,
      value: MailSendMethod.Smtp,
    },
    {
      label: helptextSystemEmail.sendMailMethod.gmail.label,
      value: MailSendMethod.Gmail,
    },
    {
      label: helptextSystemEmail.sendMailMethod.outlook.label,
      value: MailSendMethod.Outlook,
    },
  ];

  protected readonly securityOptions = [
    { label: this.translate.instant('Plain (No Encryption)'), value: MailSecurity.Plain },
    { label: this.translate.instant('SSL (Implicit TLS)'), value: MailSecurity.Ssl },
    { label: this.translate.instant('TLS (STARTTLS)'), value: MailSecurity.Tls },
  ];

  readonly helptext = helptextSystemEmail;

  private oauthCredentials = signal<MailOauthConfig | Record<string, never>>({});

  /** Certificate validation only applies to the encrypted transports. */
  protected showCertificateValidation = computed(
    () => this.supportsCertificateValidation() && this.model().security !== MailSecurity.Plain,
  );

  protected isCertificateValidationDisabled = computed(
    () => this.showCertificateValidation() && !this.model().validate_certificate,
  );

  protected hasOauthAuthorization = computed(() => {
    const creds = this.oauthCredentials();
    return !!(creds as MailOauthConfig)?.client_id
      && this.sendMethod() === (creds as MailOauthConfig).provider;
  });

  protected extraDisabled = computed(() => !this.isSmtp() && !this.hasOauthAuthorization());

  get oauthType(): OauthButtonType | undefined {
    switch (this.sendMethod()) {
      case MailSendMethod.Gmail:
        return OauthButtonType.Gmail;
      case MailSendMethod.Outlook:
        return OauthButtonType.Outlook;
      default:
        return undefined;
    }
  }

  get oauthUrl(): string | undefined {
    switch (this.sendMethod()) {
      case MailSendMethod.Gmail:
        return 'https://truenas.com/oauth/gmail?origin=';
      case MailSendMethod.Outlook:
        return 'https://www.truenas.com/oauth/outlook?origin=';
      default:
        return undefined;
    }
  }

  protected isFromEmailRequired = computed(() => this.isSmtp() || this.sendMethod() === MailSendMethod.Outlook);

  get isValid(): boolean {
    return this.form().valid() && (this.isSmtp() || this.hasOauthAuthorization());
  }

  ngOnInit(): void {
    // Either source runs through `loadFormConfig` so the base owns the loading flag, the
    // load-failure latch (which blocks Save over defaults the user never saw) and the snapshot.
    const preloaded = this.config();
    this.loadFormConfig(
      preloaded ? of(preloaded) : this.api.call('mail.config').pipe(map(toMailConfig)),
      (config) => this.initEmailForm(config),
    );
  }

  protected handleSubmit = (): SubmitResult => ({
    request$: this.api.call('mail.update', [this.prepareConfigUpdate()]),
    successMessage: this.translate.instant('Email settings updated.'),
    closeWith: () => true,
  });

  private onSendTestEmailPressed(): void {
    this.api.call('mail.local_administrator_email')
      .pipe(
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((email) => {
        if (!email) {
          this.dialogService.info(
            this.translate.instant('Email'),
            this.translate.instant('No email address is set for root user or any other local administrator. Please configure such an email address first.'),
          );
          // TODO: Consider taking user to the user edit page
          return;
        }

        this.sendTestEmail();
      });
  }

  protected onLoggedIn(credentials: unknown): void {
    this.oauthCredentials.set(credentials as MailOauthConfig);
  }

  private initEmailForm(emailConfig: MailConfig): void {
    // A disabled field is left out of `activeValue()`, so it is never sent to middleware that would reject it.
    this.supportsCertificateValidation.set(emailConfig.validate_certificate !== undefined);

    const oauth = emailConfig.oauth?.client_id ? emailConfig.oauth as MailOauthConfig : null;
    if (oauth) {
      this.sendMethodControl.setValue(oauth.provider);
      this.oauthCredentials.set(oauth);
    }

    this.model.set({
      fromemail: emailConfig.fromemail ?? '',
      fromname: emailConfig.fromname ?? '',
      outgoingserver: emailConfig.outgoingserver ?? '',
      port: emailConfig.port ?? null,
      security: emailConfig.security ?? MailSecurity.Plain,
      validate_certificate: emailConfig.validate_certificate ?? true,
      smtp: Boolean(emailConfig.smtp),
      user: emailConfig.user ?? '',
      pass: emailConfig.pass ?? '',
    });
  }

  private sendTestEmail(): void {
    const productType = this.productType();
    const edition = productType ? ` ${productTypeLabels.get(productType)}` : '';
    const email = {
      subject: 'Test Message',
      text: `This is a test message from TrueNAS${edition}.`,
    };
    const config = this.prepareConfigUpdate();

    this.dialogService.jobDialog(
      this.api.job('mail.send', [email, config]),
      { title: this.translate.instant('Email') },
    )
      .afterClosed()
      .pipe(
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.snackbar.success(this.translate.instant('Test email sent.'));
      });
  }

  private prepareConfigUpdate(): MailConfigUpdate {
    let update: MailConfigUpdate;
    if (this.isSmtp()) {
      // Username and password are hidden, so left out, without SMTP authentication.
      update = {
        ...activeValue(this.form),
        oauth: null,
      } as MailConfigUpdate;
    } else {
      const { fromemail, fromname } = this.model();
      update = {
        fromemail,
        fromname,
        oauth: {
          ...this.oauthCredentials() as MailOauthConfig,
          provider: this.sendMethod(),
        },
      };

      if (this.sendMethod() === MailSendMethod.Outlook) {
        update.outgoingserver = 'smtp-mail.outlook.com';
        update.port = 587;
        update.security = MailSecurity.Tls;
        if (this.supportsCertificateValidation()) {
          update.validate_certificate = true;
        }
      }
    }

    return update;
  }
}
