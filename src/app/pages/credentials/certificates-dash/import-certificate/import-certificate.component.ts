import {
  ChangeDetectionStrategy, Component, inject, signal,
} from '@angular/core';
import {
  form, pattern, required, validate,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
} from '@truenas/ui-components';
import { omit } from 'lodash-es';
import { filter, take } from 'rxjs/operators';
import { CertificateCreateType } from 'app/enums/certificate-create-type.enum';
import { JobState } from 'app/enums/job-state.enum';
import { Role } from 'app/enums/role.enum';
import { helptextSystemCertificates } from 'app/helptext/system/certificates';
import { CertificateCreate, toCertificateCreateArgs } from 'app/interfaces/certificate.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { normalizeCertificateNewlines } from 'app/pages/credentials/certificates-dash/utils/normalize-certificate.utils';

interface ImportCertificateModel {
  name: string;
  add_to_trusted_store: boolean;
  certificate: string;
  privatekey: string;
  passphrase: string;
  passphrase2: string;
}

@Component({
  selector: 'ix-certificate-add',
  templateUrl: './import-certificate.component.html',
  styleUrls: ['./import-certificate.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslateModule,
    IxFormComponent,
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
  ],
  providers: [SignalFormErrors],
})
export class ImportCertificateComponent extends IxFormHostForm<boolean, ImportCertificateModel> {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  private readonly model = signal<ImportCertificateModel>({
    name: '',
    add_to_trusted_store: false,
    certificate: '',
    privatekey: '',
    passphrase: '',
    passphrase2: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    pattern(path.name, /^[A-Za-z0-9_-]+$/, {
      message: this.translate.instant(helptextSystemCertificates.add.name.errors),
    });
    // The error sits on Passphrase, where `matchOthersFgValidator` put it.
    validate(path.passphrase, ({ value, valueOf }) => {
      if (value() === valueOf(path.passphrase2)) {
        return null;
      }
      return { kind: 'matchOther', message: this.translate.instant('Passphrase value must match Confirm Passphrase') };
    });
    this.serverErrors.apply(path);
  });

  protected readonly requiredRoles = [Role.CertificateWrite];
  protected readonly helptext = helptextSystemCertificates;
  protected readonly InputType = InputType;

  protected handleSubmit = (): SubmitResult => ({
    // `api.job` reports progress before it finishes; wait for the terminal Success state rather
    // than letting `<ix-form>`'s `take(1)` treat the queued job as a completed save.
    request$: this.api.job('certificate.create', [toCertificateCreateArgs(this.getPayload())]).pipe(
      filter((job) => job.state === JobState.Success),
      take(1),
    ),
    successMessage: this.translate.instant('Certificate has been created.'),
  });

  private getPayload(): CertificateCreate {
    const values = this.model();

    return {
      ...omit(values, ['passphrase2']),
      create_type: CertificateCreateType.Import,
      certificate: normalizeCertificateNewlines(values.certificate) || '',
      privatekey: normalizeCertificateNewlines(values.privatekey) || null,
      passphrase: values.passphrase || null,
    };
  }
}
