import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, computed, output, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  form, FormRoot, pattern, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
  TnStepperNextDirective,
} from '@truenas/ui-components';
import { pick } from 'lodash-es';
import { Observable, of } from 'rxjs';
import { map } from 'rxjs/operators';
import { CertificateCreateType } from 'app/enums/certificate-create-type.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextSystemCertificates } from 'app/helptext/system/certificates';
import { CertificateProfile, CertificateProfiles, toCertificateProfiles } from 'app/interfaces/certificate.interface';
import { Option } from 'app/interfaces/option.interface';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

export interface CsrIdentifierAndTypeModel {
  name: string;
  create_type: CertificateCreateType;
  profile: string;
}

@Component({
  selector: 'ix-csr-identifier-and-type',
  templateUrl: './csr-identifier-and-type.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    FormRoot,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnInputComponent,
    TnSelectComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperNextDirective,
    TranslateModule,
  ],
})
export class CsrIdentifierAndTypeComponent implements OnInit, SummaryProvider {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private errorHandler = inject(ErrorHandlerService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  readonly profileSelected = output<CertificateProfile>();

  private readonly model = signal<CsrIdentifierAndTypeModel>({
    name: '',
    create_type: CertificateCreateType.CreateCsr,
    profile: '',
  });

  readonly form = form(this.model, (path) => {
    required(path.name);
    pattern(path.name, /^[A-Za-z0-9_-]+$/, {
      message: this.translate.instant(helptextSystemCertificates.add.name.errors),
    });
  });

  // Drives the stepper's linear gating.
  readonly completed = computed(() => this.form().valid());

  readonly isImport = computed(() => this.model().create_type === CertificateCreateType.ImportCsr);

  profiles: CertificateProfiles;
  profileOptions$: Observable<Option[]>;

  readonly helptext = helptextSystemCertificates;

  readonly createTypes = new Map<CertificateCreateType, string>([
    [CertificateCreateType.CreateCsr, this.translate.instant('Certificate Signing Request')],
    [CertificateCreateType.ImportCsr, this.translate.instant('Import Certificate Signing Request')],
  ]);

  readonly createTypes$ = of(mapToOptions(this.createTypes, this.translate));

  ngOnInit(): void {
    this.loadProfiles();
  }

  getSummary(): SummarySection {
    const values = this.model();

    const summary = [
      { label: this.translate.instant('Name'), value: values.name },
      { label: this.translate.instant('Type'), value: this.createTypes.get(values.create_type) || values.create_type },
    ];

    if (values.profile) {
      summary.push({ label: this.translate.instant('Profile'), value: values.profile });
    }

    return summary;
  }

  getPayload(): Pick<CsrIdentifierAndTypeModel, 'name' | 'create_type'> {
    return pick(this.model(), ['name', 'create_type']);
  }

  /** The select's options are the profile names. */
  protected onProfileChange(profileName: unknown): void {
    this.profileSelected.emit(this.profiles[profileName as string]);
  }

  private loadProfiles(): void {
    this.api.call('webui.crypto.csr_profiles')
      .pipe(map(toCertificateProfiles), this.errorHandler.withErrorHandler(), takeUntilDestroyed(this.destroyRef))
      .subscribe((profiles) => {
        this.profiles = profiles;
        const profileOptions = Object.keys(profiles).map((name) => ({ label: name, value: name }));
        this.profileOptions$ = of(profileOptions);
        this.cdr.markForCheck();
      });
  }
}
