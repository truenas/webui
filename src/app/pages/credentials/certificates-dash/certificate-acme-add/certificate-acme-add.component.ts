import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, input, inject, signal,
} from '@angular/core';
import {
  applyEach, form, min, pattern, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormListComponent,
  TnFormListItemComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
} from '@truenas/ui-components';
import { map } from 'rxjs';
import { CertificateCreateType } from 'app/enums/certificate-create-type.enum';
import { Role } from 'app/enums/role.enum';
import { choicesToOptions, idNameArrayToOptions } from 'app/helpers/operators/options.operators';
import { helptextSystemCertificates } from 'app/helptext/system/certificates';
import { Certificate, CertificateCreate, toCertificateCreateArgs } from 'app/interfaces/certificate.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { ignoreTranslation, TranslatedString } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';

interface DomainAuthenticator {
  domain: TranslatedString;
  authenticator: number | null;
}

interface CertificateAcmeAddModel {
  name: string;
  tos: boolean;
  renew_days: number | null;
  acme_directory_uri: string;
  custom_acme_directory_uri: boolean;
  domains: DomainAuthenticator[];
}

@Component({
  selector: 'ix-certificate-acme-add',
  templateUrl: './certificate-acme-add.component.html',
  styleUrls: ['./certificate-acme-add.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TnFormListComponent,
    TnFormListItemComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class CertificateAcmeAddComponent extends IxFormHostForm<boolean, CertificateAcmeAddModel> implements OnInit {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private dialogService = inject(DialogService);
  private serverErrors = inject(SignalFormErrors);

  protected readonly requiredRoles = [Role.CertificateWrite];

  private readonly model = signal<CertificateAcmeAddModel>({
    name: '',
    tos: false,
    renew_days: 10,
    acme_directory_uri: '',
    custom_acme_directory_uri: false,
    domains: [],
  });

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    pattern(path.name, /^[A-Za-z0-9_-]+$/, {
      message: this.translate.instant(helptextSystemCertificates.add.name.errors),
    });
    // `required` on a checkbox fails while it is `false`, like `Validators.requiredTrue`.
    required(path.tos);
    required(path.renew_days);
    min(path.renew_days, 0);
    required(path.acme_directory_uri);
    applyEach(path.domains, (domain) => required(domain.authenticator));
    this.serverErrors.apply(path);
  });

  /**
   * CSR to create the ACME certificate from, supplied by the `<tn-side-panel>` host. Required:
   * the payload below is meaningless without it, and `csr_id: undefined` would be dropped by
   * JSON serialisation and rejected by middleware rather than failing here.
   */
  readonly csr = input.required<Certificate>();

  protected readonly acmeDirectoryUris$ = this.api.call('certificate.acme_server_choices').pipe(choicesToOptions());
  protected readonly authenticators$ = this.api.query('acme.dns.authenticator.query').pipe(idNameArrayToOptions());

  protected readonly helptext = helptextSystemCertificates;

  protected readonly InputType = InputType;

  ngOnInit(): void {
    this.loadDomains(this.csr());
  }

  protected handleSubmit = (): SubmitResult => {
    const formValues = this.model();

    const dnsMapping = formValues.domains.reduce((mapping, { domain, authenticator }) => {
      return {
        ...mapping,
        [domain]: authenticator,
      };
    }, {} as Record<string, number | null>);

    const payload: CertificateCreate = {
      name: formValues.name,
      csr_id: this.csr().id,
      tos: formValues.tos,
      create_type: CertificateCreateType.CreateAcme,
      renew_days: formValues.renew_days,
      acme_directory_uri: formValues.acme_directory_uri,
      dns_mapping: dnsMapping,
    };

    return {
      request$: this.dialogService.jobDialog(
        this.api.job('certificate.create', [toCertificateCreateArgs(payload)]),
        {
          title: this.translate.instant('Creating ACME Certificate'),
        },
      ).afterClosed(),
      successMessage: this.translate.instant('ACME Certificate Created'),
    };
  };

  private loadDomains(csr: Certificate): void {
    this.loadFormConfig(
      // Middleware declares the names as `unknown[]`; they are the CSR's domains, as strings.
      this.api.call('webui.crypto.get_certificate_domain_names', [csr.id]).pipe(map((names) => names as string[])),
      (domains) => {
        this.model.update((model) => ({
          ...model,
          domains: domains.map((domain): DomainAuthenticator => ({
            domain: ignoreTranslation(domain),
            authenticator: null,
          })),
        }));
      },
    );
  }
}
