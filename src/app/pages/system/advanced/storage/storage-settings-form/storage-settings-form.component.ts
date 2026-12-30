import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, computed, inject, signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  disabled, form, hidden, required,
} from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnSelectComponent, TnTestIdDirective } from '@truenas/ui-components';
import {
  forkJoin, map, Observable, of,
} from 'rxjs';
import { tap } from 'rxjs/operators';
import { Role } from 'app/enums/role.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { Weekday, weekdayLabels } from 'app/enums/weekday.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextSystemAdvanced } from 'app/helptext/system/advanced';
import { AuthService } from 'app/modules/auth/auth.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { timeOptionTestId } from 'app/modules/forms/ix-forms/constants/tn-select-option-test-id.constant';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { WarningComponent } from 'app/modules/warning/warning.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { TaskService } from 'app/services/task.service';
import { AppState } from 'app/store';
import { selectService } from 'app/store/services/services.selectors';
import { advancedConfigUpdated } from 'app/store/system-config/system-config.actions';

interface StorageSettingsFormModel {
  systemDatasetPool: string;
  priorityResilver: {
    enabled: boolean;
    begin: string;
    end: string;
    weekday: Weekday[];
  };
}

@Component({
  selector: 'ix-storage-settings-form',
  styleUrls: ['./storage-settings-form.component.scss'],
  templateUrl: './storage-settings-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TranslateModule,
    AsyncPipe,
    WarningComponent,
  ],
  providers: [SignalFormErrors],
})
export class StorageSettingsFormComponent extends IxFormHostForm<boolean, StorageSettingsFormModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private store$ = inject<Store<AppState>>(Store);
  private taskService = inject(TaskService);
  private auth = inject(AuthService);
  private serverErrors = inject(SignalFormErrors);

  protected readonly rolesToEditPool = [Role.DatasetWrite];
  protected readonly rolesToEditPriorityResilver = [Role.PoolWrite];

  protected readonly helptext = helptextSystemAdvanced.storageSettings;

  /** Each section is saved through its own endpoint, behind its own role; without the role it is read-only. */
  private readonly canEditPool = toSignal(this.auth.hasRole(this.rolesToEditPool), { initialValue: false });
  private readonly canEditPriorityResilver = toSignal(
    this.auth.hasRole(this.rolesToEditPriorityResilver),
    { initialValue: false },
  );

  private readonly model = signal<StorageSettingsFormModel>({
    systemDatasetPool: '',
    priorityResilver: {
      enabled: true,
      begin: '',
      end: '',
      weekday: [
        Weekday.Monday,
        Weekday.Tuesday,
        Weekday.Wednesday,
        Weekday.Thursday,
        Weekday.Friday,
        Weekday.Saturday,
        Weekday.Sunday,
      ],
    },
  });

  protected readonly isPriorityResilverEnabled = computed(() => this.model().priorityResilver.enabled);

  /**
   * The schedule is hidden while priority resilvering is off, so an emptied Days of the Week no longer blocks
   * Save. It is still sent as the model holds it, as the Reactive form did.
   */
  protected readonly form = form(this.model, (path) => {
    required(path.systemDatasetPool);
    disabled(path.systemDatasetPool, { when: () => !this.canEditPool() });
    disabled(path.priorityResilver, { when: () => !this.canEditPriorityResilver() });

    const resilver = path.priorityResilver;
    hidden(resilver.weekday, { when: () => !this.isPriorityResilverEnabled() });
    hidden(resilver.begin, { when: () => !this.isPriorityResilverEnabled() });
    hidden(resilver.end, { when: () => !this.isPriorityResilverEnabled() });
    requiredList(resilver.weekday);
    this.serverErrors.apply(path);
  });

  protected poolOptions$ = this.api.call('systemdataset.pool_choices').pipe(choicesToOptions());
  protected daysOfWeek$ = of(mapToOptions(weekdayLabels, this.translate));
  protected timeOptions$ = of(this.taskService.getTimeOptions());
  protected readonly timeOptionTestId = timeOptionTestId;

  protected isSmbRunning$ = this.store$.select(selectService(ServiceName.Cifs)).pipe(
    map((service) => service?.state === ServiceStatus.Running),
  );

  ngOnInit(): void {
    this.setFormData();
  }

  private setFormData(): void {
    this.loadFormConfig(
      forkJoin([
        this.api.call('systemdataset.config'),
        this.api.call('pool.resilver.config'),
      ]),
      ([systemDatasetConfig, resilverConfig]) => {
        // Laid over the defaults as `patchValue` did: the resilver config's `id` is not a field.
        this.model.update((model) => patchModelValue(model, {
          systemDatasetPool: systemDatasetConfig.pool ?? '',
          priorityResilver: resilverConfig,
        }));
      },
    );
  }

  // Sends only the sections the user actually touched — the two settings live behind separate
  // endpoints (and separate roles), so an untouched one must not be re-submitted.
  protected handleSubmit = (): SubmitResult => {
    const requests: Observable<unknown>[] = [];

    if (this.form.priorityResilver().dirty()) {
      const updateResilver$ = this.api.call('pool.resilver.update', [this.model().priorityResilver]);
      requests.push(updateResilver$);
    }

    if (this.form.systemDatasetPool().dirty()) {
      const updatePool$ = this.api.job('systemdataset.update', [{ pool: this.model().systemDatasetPool }]).pipe(
        tap(() => this.store$.dispatch(advancedConfigUpdated())),
      );
      requests.push(updatePool$);
    }

    if (requests.length === 0) {
      // Nothing changed: close as a cancel (falsy payload) so the opener doesn't reload, and stay
      // silent — a function returning `null` is a per-result decision, so it draws no dev warning.
      return {
        request$: of(null),
        successMessage: () => null,
        closeWith: () => false,
      };
    }

    return {
      request$: forkJoin(requests),
      successMessage: this.translate.instant('Storage Settings Updated.'),
    };
  };
}
