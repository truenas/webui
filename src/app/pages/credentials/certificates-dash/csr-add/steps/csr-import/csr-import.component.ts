import {
  ChangeDetectionStrategy, Component, computed, inject, signal,
} from '@angular/core';
import {
  form, FormRoot, required, validate,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnButtonComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
  TnStepperNextDirective, TnStepperPreviousDirective,
} from '@truenas/ui-components';
import { helptextSystemCertificates } from 'app/helptext/system/certificates';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { getCertificatePreview } from 'app/pages/credentials/certificates-dash/utils/get-certificate-preview.utils';
import { normalizeCertificateNewlines } from 'app/pages/credentials/certificates-dash/utils/normalize-certificate.utils';

interface CsrImportModel {
  CSR: string;
  privatekey: string;
  passphrase: string;
  passphrase2: string;
}

@Component({
  selector: 'ix-csr-import',
  templateUrl: './csr-import.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    FormRoot,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnInputComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperPreviousDirective,
    TnStepperNextDirective,
    TranslateModule,
  ],
})
export class CsrImportComponent implements SummaryProvider {
  private translate = inject(TranslateService);

  protected readonly InputType = InputType;

  private readonly model = signal<CsrImportModel>({
    CSR: '',
    privatekey: '',
    passphrase: '',
    passphrase2: '',
  });

  readonly form = form(this.model, (path) => {
    required(path.CSR);
    required(path.privatekey);
    // The error sits on Passphrase, where `matchOthersFgValidator` put it.
    validate(path.passphrase, ({ value, valueOf }) => {
      if (value() === valueOf(path.passphrase2)) {
        return null;
      }
      return { kind: 'matchOther', message: this.translate.instant('Passphrase value must match Confirm Passphrase') };
    });
  });

  // Drives the stepper's linear gating.
  readonly completed = computed(() => this.form().valid());

  readonly helptext = helptextSystemCertificates;

  getSummary(): SummarySection {
    const values = this.model();
    const csrPreview = getCertificatePreview(values.CSR);

    const summary: SummarySection = [
      {
        label: this.translate.instant('Signing Request'),
        value: csrPreview,
      },
    ];

    if (values.passphrase) {
      summary.push({ label: 'Passphrase', value: 'With passphrase' });
    }

    return summary;
  }

  getPayload(): { CSR: string; privatekey: string | null; passphrase: string | null } {
    const values = this.model();

    return {
      CSR: normalizeCertificateNewlines(values.CSR) || '',
      privatekey: normalizeCertificateNewlines(values.privatekey) || null,
      passphrase: values.passphrase?.trim() || null,
    };
  }
}
