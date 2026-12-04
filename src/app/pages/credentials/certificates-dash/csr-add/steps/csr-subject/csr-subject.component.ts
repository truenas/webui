import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, inject, signal,
} from '@angular/core';
import { form, FormRoot, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnChipInputComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
  TnSelectComponent, TnStepperNextDirective, TnStepperPreviousDirective,
} from '@truenas/ui-components';
import { pickBy } from 'lodash-es';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { helptextSystemCertificates } from 'app/helptext/system/certificates';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { requiredList, validateEmail } from 'app/modules/forms/signal-forms/signal-validators';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { SystemGeneralService } from 'app/services/system-general.service';

interface CsrSubjectModel {
  country: string;
  state: string;
  city: string;
  organization: string;
  organizational_unit: string;
  email: string;
  common: string;
  san: string[];
}

@Component({
  selector: 'ix-csr-subject',
  templateUrl: './csr-subject.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    FormRoot,
    TnSelectComponent,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnInputComponent,
    TnChipInputComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperPreviousDirective,
    TnStepperNextDirective,
    TranslateModule,
  ],
})
export class CsrSubjectComponent implements SummaryProvider {
  private systemGeneralService = inject(SystemGeneralService);
  private translate = inject(TranslateService);

  private readonly model = signal<CsrSubjectModel>({
    country: 'US',
    state: '',
    city: '',
    organization: '',
    organizational_unit: '',
    email: '',
    common: '',
    san: [],
  });

  readonly form = form(this.model, (path) => {
    required(path.country);
    required(path.state);
    required(path.city);
    required(path.organization);
    required(path.email);
    validateEmail(path.email);
    requiredList(path.san);
  });

  // Drives the stepper's linear gating.
  readonly completed = computed(() => this.form().valid());

  readonly helptext = helptextSystemCertificates;

  readonly countries$ = this.systemGeneralService.getCertificateCountryChoices()
    .pipe(choicesToOptions());

  getSummary(): SummarySection {
    const values = this.model();
    const summary = [
      {
        label: this.translate.instant('SAN'),
        value: values.san.join(', '),
      },
    ];

    if (values.common) {
      summary.push({ label: this.translate.instant('Common Name'), value: values.common });
    }

    summary.push({ label: this.translate.instant('Email'), value: values.email || '' });

    // Dept of Connections, Cisco, New York, NY, United States
    const subjectFields = [
      'organizational_unit',
      'organization',
      'city',
      'state',
      'country',
    ] as const;
    const subject = subjectFields.map((field) => values[field]).filter(Boolean).join(', ');
    summary.push({ label: this.translate.instant('Subject'), value: subject });

    return summary;
  }

  getPayload(): Partial<CsrSubjectModel> {
    // Filter out empty values
    return pickBy(this.model(), Boolean);
  }
}
