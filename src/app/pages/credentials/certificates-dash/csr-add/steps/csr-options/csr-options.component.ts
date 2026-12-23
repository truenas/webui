import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, input, inject, signal,
} from '@angular/core';
import {
  form, FormRoot, hidden, min, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnButtonComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
  TnSelectComponent, TnStepperNextDirective, TnStepperPreviousDirective,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import {
  CertificateDigestAlgorithm,
  certificateDigestAlgorithmLabels,
  certificateKeyLengths,
} from 'app/enums/certificate-digest-algorithm.enum';
import { CertificateKeyType, certificateKeyTypeLabels } from 'app/enums/certificate-key-type.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextSystemCertificates } from 'app/helptext/system/certificates';
import { CertificateProfile } from 'app/interfaces/certificate.interface';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { ApiService } from 'app/modules/websocket/api.service';

export interface CsrOptionsModel {
  key_type: CertificateKeyType;
  key_length: number;
  ec_curve: string;
  digest_algorithm: CertificateDigestAlgorithm;
  lifetime: number | null;
}

@Component({
  selector: 'ix-csr-options',
  templateUrl: './csr-options.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    FormRoot,
    TnSelectComponent,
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
export class CsrOptionsComponent implements SummaryProvider {
  private translate = inject(TranslateService);
  private api = inject(ApiService);

  hasLifetime = input(false);

  protected readonly InputType = InputType;

  private readonly model = signal<CsrOptionsModel>({
    key_type: CertificateKeyType.Rsa,
    key_length: 2048,
    ec_curve: 'BrainpoolP384R1',
    digest_algorithm: CertificateDigestAlgorithm.Sha256,
    lifetime: 3650,
  });

  /** Lifetime is only shown and sent when `hasLifetime` is set, so it only blocks the step then. */
  readonly form = form(this.model, (path) => {
    hidden(path.lifetime, { when: () => !this.hasLifetime() });
    required(path.lifetime);
    min(path.lifetime, 0);
  });

  // Drives the stepper's linear gating.
  readonly completed = computed(() => this.form().valid());

  readonly helptext = helptextSystemCertificates;

  protected readonly isRsa = computed(() => this.model().key_type === CertificateKeyType.Rsa);

  readonly keyTypes$ = of(mapToOptions(certificateKeyTypeLabels, this.translate));
  readonly digestAlgorithms$ = of(mapToOptions(certificateDigestAlgorithmLabels, this.translate));
  readonly keyLengths$ = of(certificateKeyLengths);
  readonly ecCurves$ = this.api.call('certificate.ec_curve_choices').pipe(choicesToOptions());

  getSummary(): SummarySection {
    const values = this.model();

    const summary: SummarySection = [];

    summary.push(
      {
        label: this.translate.instant('Key Type'),
        value: certificateKeyTypeLabels.get(values.key_type) || values.key_type,
      },
      this.isRsa()
        ? { label: this.translate.instant('Key Length'), value: String(values.key_length) }
        : { label: this.translate.instant('EC Curve'), value: String(values.ec_curve) },
      { label: this.translate.instant('Digest Algorithm'), value: values.digest_algorithm },
    );

    if (this.hasLifetime()) {
      summary.push({ label: this.translate.instant('Lifetime'), value: String(values.lifetime) });
    }

    return summary;
  }

  getPayload(): Partial<CsrOptionsModel> {
    const values = this.model();
    const payload: Partial<CsrOptionsModel> = {
      key_type: values.key_type,
      digest_algorithm: values.digest_algorithm,
    };

    if (this.isRsa()) {
      payload.key_length = values.key_length;
    } else {
      payload.ec_curve = values.ec_curve;
    }

    if (this.hasLifetime()) {
      payload.lifetime = values.lifetime;
    }

    return payload;
  }

  /** Lays the fields a CSR profile sets over the form, as `patchValue` did. */
  patchFromProfile(fields: Omit<CertificateProfile, 'cert_extensions'>): void {
    this.model.set(patchModelValue(this.model(), toFormModel(fields)));
  }
}
