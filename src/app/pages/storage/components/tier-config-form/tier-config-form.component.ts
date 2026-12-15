import {
  ChangeDetectionStrategy, Component, computed, OnInit, signal, inject,
} from '@angular/core';
import {
  form, max, min, required,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType,
  TnBannerComponent, TnCheckboxComponent,
  TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
} from '@truenas/ui-components';
import { helptextTiering } from 'app/helptext/storage/tiering';
import { ZfsTierConfig } from 'app/interfaces/zfs-tier.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ApiService } from 'app/modules/websocket/api.service';

interface TierConfigFormModel {
  enabled: boolean;
  max_concurrent_jobs: number | null;
  max_used_percentage: number | null;
  special_class_metadata_reserve_pct: number | null;
}

@Component({
  selector: 'ix-tier-config-form',
  templateUrl: './tier-config-form.component.html',
  styleUrls: ['./tier-config-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnCheckboxComponent,
    TnInputComponent,
    TnBannerComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class TierConfigFormComponent extends IxFormHostForm<boolean, TierConfigFormModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  protected readonly InputType = InputType;

  protected readonly helptext = helptextTiering;

  // Bounds mirror the zfs.tier.update API schema and are interpolated into the field hints.
  protected readonly concurrentJobsRange = { min: 1, max: 10 };
  protected readonly maxUsedRange = { min: 70, max: 95 };
  protected readonly reserveRange = { min: 10, max: 30 };

  private readonly model = signal<TierConfigFormModel>({
    enabled: false,
    max_concurrent_jobs: 1,
    max_used_percentage: 80,
    special_class_metadata_reserve_pct: 25,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.max_concurrent_jobs);
    min(path.max_concurrent_jobs, this.concurrentJobsRange.min);
    max(path.max_concurrent_jobs, this.concurrentJobsRange.max);

    required(path.max_used_percentage);
    min(path.max_used_percentage, this.maxUsedRange.min);
    max(path.max_used_percentage, this.maxUsedRange.max);

    required(path.special_class_metadata_reserve_pct);
    min(path.special_class_metadata_reserve_pct, this.reserveRange.min);
    max(path.special_class_metadata_reserve_pct, this.reserveRange.max);

    this.serverErrors.apply(path);
  });

  private readonly initialEnabled = signal(false);
  protected readonly showEnabledWarning = computed(() => this.model().enabled && !this.initialEnabled());

  ngOnInit(): void {
    this.loadFormConfig(this.api.call('zfs.tier.config'), (config: ZfsTierConfig) => {
      this.initialEnabled.set(config.enabled);
      this.model.set(patchModelValue(this.model(), config));
    });
  }

  protected handleSubmit = (): SubmitResult => ({
    request$: this.api.call('zfs.tier.update', [this.model()]),
    successMessage: this.translate.instant('Tiering configuration updated.'),
  });
}
