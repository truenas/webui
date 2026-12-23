import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, computed, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, FormRoot, hidden } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnButtonComponent, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent, TnSelectComponent, TnStepperNextDirective, TnStepperPreviousDirective,
} from '@truenas/ui-components';
import {
  isUndefined, mapValues, omit, omitBy,
} from 'lodash-es';
import { of } from 'rxjs';
import { ExtendedKeyUsageFlag } from 'app/enums/extended-key-usage-flag.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { findLabelsByValue } from 'app/helpers/options.helper';
import { helptextSystemCertificates } from 'app/helptext/system/certificates';
import {
  CertificateCreate,
  CertificateExtension,
  CertificateExtensions,
  KeyUsages,
} from 'app/interfaces/certificate.interface';
import { Option } from 'app/interfaces/option.interface';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { SummaryItem, SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { TranslateOptionsPipe } from 'app/modules/translate/translate-options/translate-options.pipe';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  extensionsToSelectValues,
} from 'app/pages/credentials/certificates-dash/csr-add/steps/csr-constraints/extensions-to-select-values.utils';
import {
  BasicConstraint,
  basicConstraintOptions,
  keyUsageOptions,
} from 'app/pages/credentials/certificates-dash/csr-add/steps/csr-constraints/extensions.constants';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface CsrConstraintsModel {
  BasicConstraints: {
    enabled: boolean;
    path_length: number | null;
    BasicConstraints: BasicConstraint[];
  };
  ExtendedKeyUsage: {
    enabled: boolean;
    usages: ExtendedKeyUsageFlag[];
    extension_critical: boolean;
  };
  KeyUsage: {
    enabled: boolean;
    KeyUsage: string[];
  };
}

@Component({
  selector: 'ix-csr-constraints',
  templateUrl: './csr-constraints.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    FormRoot,
    TnCheckboxComponent,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnInputComponent,
    TnSelectComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperPreviousDirective,
    TnStepperNextDirective,
    TranslateModule,
    TranslateOptionsPipe,
  ],
})
export class CsrConstraintsComponent implements OnInit, SummaryProvider {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private cdr = inject(ChangeDetectorRef);
  private errorHandler = inject(ErrorHandlerService);
  private destroyRef = inject(DestroyRef);

  private readonly model = signal<CsrConstraintsModel>({
    BasicConstraints: {
      enabled: false,
      path_length: null,
      BasicConstraints: [],
    },
    ExtendedKeyUsage: {
      enabled: false,
      usages: [],
      extension_critical: false,
    },
    KeyUsage: {
      enabled: false,
      KeyUsage: [],
    },
  });

  /**
   * Usages are required only while Extended Key Usage is on: hiding them otherwise skips the check.
   * The payload still carries every value, as it did with `getRawValue()`.
   */
  readonly form = form(this.model, (path) => {
    hidden(path.ExtendedKeyUsage.usages, { when: ({ valueOf }) => !valueOf(path.ExtendedKeyUsage.enabled) });
    requiredList(path.ExtendedKeyUsage.usages);
  });

  // Drives the stepper's linear gating.
  readonly completed = computed(() => this.form().valid());

  readonly helptext = helptextSystemCertificates;

  protected readonly InputType = InputType;

  readonly basicConstraintsOptions$ = of(basicConstraintOptions);
  readonly keyUsageOptions$ = of(keyUsageOptions);
  extendedKeyUsageOptions$ = of<Option[]>([]);

  private extendedKeyUsageOptions: Option[] = [];

  ngOnInit(): void {
    this.loadKeyUsageOptions();
  }

  hasExtension(extension: CertificateExtension): boolean {
    return this.model()[extension].enabled;
  }

  getSummary(): SummarySection {
    return [
      ...this.getBasicConstraintsSummary(),
      ...this.getExtendedKeyUsageSummary(),
      ...this.getKeyUsageSummary(),
    ];
  }

  getPayload(): Pick<CertificateCreate, 'cert_extensions'> {
    const {
      BasicConstraints: basicConstraints,
      ExtendedKeyUsage: extendedKeyUsage,
      KeyUsage: keyUsage,
    } = this.model();

    return {
      cert_extensions: {
        BasicConstraints: {
          enabled: basicConstraints.enabled,
          ca: basicConstraints.BasicConstraints.includes(BasicConstraint.Ca),
          extension_critical: basicConstraints.BasicConstraints.includes(BasicConstraint.ExtensionCritical),
          path_length: basicConstraints.path_length,
        },
        ExtendedKeyUsage: {
          enabled: extendedKeyUsage.enabled,
          extension_critical: extendedKeyUsage.extension_critical,
          usages: extendedKeyUsage.usages,
        },
        KeyUsage: {
          ...keyUsage.KeyUsage.reduce((acc, usage) => {
            return {
              ...acc,
              [usage]: true,
            };
          }, {} as KeyUsages),
          enabled: keyUsage.enabled,
        },
      },
    };
  }

  setFromProfile(extensions: CertificateExtensions): void {
    const {
      BasicConstraints: basicConstraints,
      ExtendedKeyUsage: extendedKeyUsage,
      KeyUsage: keyUsage,
    } = extensions;

    if (basicConstraints) {
      this.patch({
        BasicConstraints: {
          enabled: basicConstraints.enabled,
          path_length: basicConstraints.path_length || null,
          BasicConstraints: extensionsToSelectValues(
            omit(basicConstraints, ['enabled', 'path_length']),
          ) as BasicConstraint[],
        },
      });
    }
    if (extendedKeyUsage) {
      this.patch({
        ExtendedKeyUsage: {
          enabled: extendedKeyUsage.enabled,
          extension_critical: extendedKeyUsage.extension_critical,
          usages: extendedKeyUsage.usages,
        },
      });
    }
    if (keyUsage) {
      this.patch({
        KeyUsage: {
          enabled: keyUsage.enabled,
          KeyUsage: extensionsToSelectValues(omit(keyUsage, ['enabled'])),
        },
      });
    }
  }

  /**
   * `patchValue` for the model. A profile may leave a setting out (`ExtendedKeyUsage: {}`); that setting
   * keeps its value, since a model key set to `undefined` loses its field.
   */
  private patch(values: Partial<CsrConstraintsModel>): void {
    const defined = mapValues(values, (group) => omitBy(group, isUndefined));
    this.model.set(patchModelValue(this.model(), toFormModel(defined)));
  }

  private getBasicConstraintsSummary(): SummaryItem[] {
    if (!this.hasExtension('BasicConstraints')) {
      return [];
    }

    const summary = [
      {
        label: this.translate.instant('Basic Constraints'),
        value: this.model().BasicConstraints.BasicConstraints
          .map(findLabelsByValue(basicConstraintOptions))
          .join(', '),
      },
    ];

    if (this.model().BasicConstraints.path_length) {
      summary.push({
        label: this.translate.instant('Path Length'),
        value: String(this.model().BasicConstraints.path_length),
      });
    }

    return summary;
  }

  private getExtendedKeyUsageSummary(): SummaryItem[] {
    if (!this.hasExtension('ExtendedKeyUsage')) {
      return [];
    }

    const summary = [
      {
        label: this.translate.instant('Extended Key Usage'),
        value: this.model().ExtendedKeyUsage.usages
          .map(findLabelsByValue(this.extendedKeyUsageOptions))
          .join(', '),
      },
    ];

    if (this.model().ExtendedKeyUsage.extension_critical) {
      summary.push({
        label: this.translate.instant('Critical Extension'),
        value: this.translate.instant('Yes'),
      });
    }

    return summary;
  }

  private getKeyUsageSummary(): SummaryItem[] {
    if (!this.hasExtension('KeyUsage')) {
      return [];
    }

    return [
      {
        label: this.translate.instant('Key Usage'),
        value: this.model().KeyUsage.KeyUsage
          .map(findLabelsByValue(keyUsageOptions))
          .join(', '),
      },
    ];
  }

  private loadKeyUsageOptions(): void {
    this.api.call('certificate.extended_key_usage_choices')
      .pipe(
        choicesToOptions(),
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((options) => {
        this.extendedKeyUsageOptions = options;
        this.extendedKeyUsageOptions$ = of(options);
        this.cdr.markForCheck();
      });
  }
}
