import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, Type, ViewContainerRef,
  computed, viewChild, inject, input, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, required } from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { finalize, of } from 'rxjs';
import { map } from 'rxjs/operators';
import { AlertLevel, alertLevelLabels } from 'app/enums/alert-level.enum';
import { alertServiceNames, AlertServiceType } from 'app/enums/alert-service-type.enum';
import { Role } from 'app/enums/role.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextAlertService } from 'app/helptext/system/alert-service';
import { AlertService, AlertServiceEdit, toAlertServiceCreateArgs } from 'app/interfaces/alert-service.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import {
  SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  AwsSnsServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/aws-sns-service/aws-sns-service.component';
import {
  AlertServiceSettingsForm,
} from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';
import {
  EmailServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/email-service/email-service.component';
import {
  InfluxDbServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/influx-db-service/influx-db-service.component';
import {
  MattermostServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/mattermost-service/mattermost-service.component';
import {
  OpsGenieServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/ops-genie-service/ops-genie-service.component';
import {
  PagerDutyServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/pager-duty-service/pager-duty-service.component';
import {
  SlackServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/slack-service/slack-service.component';
import {
  SnmpTrapServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/snmp-trap-service/snmp-trap-service.component';
import {
  SplunkOnCallServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/splunk-on-call-service/splunk-on-call-service.component';
import {
  TelegramServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/telegram-service/telegram-service.component';

interface AlertServiceFormModel {
  name: string;
  enabled: boolean;
  type: AlertServiceType;
  level: AlertLevel;
}

const alertServiceForms = new Map<AlertServiceType, Type<AlertServiceSettingsForm>>([
  [AlertServiceType.AwsSns, AwsSnsServiceComponent],
  [AlertServiceType.Mail, EmailServiceComponent],
  [AlertServiceType.InfluxDb, InfluxDbServiceComponent],
  [AlertServiceType.Mattermost, MattermostServiceComponent],
  [AlertServiceType.OpsGenie, OpsGenieServiceComponent],
  [AlertServiceType.PagerDuty, PagerDutyServiceComponent],
  [AlertServiceType.Slack, SlackServiceComponent],
  [AlertServiceType.SnmpTrap, SnmpTrapServiceComponent],
  [AlertServiceType.Telegram, TelegramServiceComponent],
  [AlertServiceType.SplunkOnCall, SplunkOnCallServiceComponent],
]);

@Component({
  selector: 'ix-alert-service',
  templateUrl: './alert-service.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    IxFormComponent,
    TranslateModule,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class AlertServiceComponent extends IxFormHostForm<boolean, AlertServiceFormModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);
  private snackbar = inject(SnackbarService);
  private dialogService = inject(DialogService);
  private destroyRef = inject(DestroyRef);

  /** The record being edited, supplied by the `<tn-side-panel>` host (null = create). */
  readonly alertServiceToEdit = input<AlertService | undefined>(undefined);

  readonly requiredRoles = [Role.AlertWrite];

  protected readonly model = signal<AlertServiceFormModel>({
    name: '',
    enabled: true,
    type: AlertServiceType.AwsSns,
    level: AlertLevel.Warning,
  });

  // The form the inner `<ix-form>` owns. The type's settings form is rendered dynamically alongside
  // it and is not part of it, so its validity reaches `<ix-form>` as `extraDisabled` and its dirty
  // state is folded into `hasUnsavedChanges` below.
  protected readonly form = form(this.model, (path) => {
    required(path.name);
    this.serverErrors.apply(path);
  });

  services$ = of(alertServiceNames);
  levels$ = of(alertLevelLabels).pipe(
    map((levels) => mapToOptions(levels, this.translate)),
  );

  // Drives the `<ix-form>` wrapper's loading state (and, through it, the hosting side
  // panel's progress bar) while a Send Test Alert call is in flight. Submit's own loading
  // state is handled by the wrapper internally.
  protected readonly testAlertLoading = signal(false);

  // Resolved in ngOnInit (not a field initializer): the `<tn-side-panel>` host supplies the
  // record through the `alertServiceToEdit` input, and inputs aren't set until after
  // construction.
  private existingAlertService: AlertService | undefined;

  /** The settings form rendered for the selected type, kept as a signal so its validity is tracked. */
  private readonly alertServiceFormRef = signal<AlertServiceSettingsForm | null>(null);
  protected readonly childFormInvalid = computed(() => !(this.alertServiceFormRef()?.isValid() ?? false));

  /** The type the settings form was last rendered for, so only a real change re-renders it. */
  private renderedType: AlertServiceType | null = null;

  private readonly alertServiceContainer = viewChild.required('alertServiceContainer', { read: ViewContainerRef });

  readonly helptext = helptextAlertService;

  get isNew(): boolean {
    return !this.existingAlertService;
  }

  /**
   * Host hook (`<tn-side-panel>` closeGuard). The settings form's dirty state is invisible to
   * `<ix-form>`, so both are checked, plus `hadTypeChange`: re-rendering the settings form on a
   * `type` change resets its dirty flag even though the user's edit stands.
   */
  override hasUnsavedChanges(): boolean {
    return super.hasUnsavedChanges() || Boolean(this.alertServiceFormRef()?.isDirty()) || this.hadTypeChange;
  }

  /** Secondary footer action rendered by the `<tn-side-panel>` host beside Save. */
  readonly footerActions: SidePanelFooterAction[] = [{
    label: T('Send Test Alert'),
    testId: 'send-test-alert',
    requiredRoles: this.requiredRoles,
    disabled: () => !this.canSubmit(),
    onClick: () => this.onSendTestAlert(),
  }];

  // Sticky: changing `type` replaces the settings form with a pristine one, so the form counts as
  // dirty from then on, even if the user switches back. A needless confirm beats lost edits.
  private hadTypeChange = false;

  ngOnInit(): void {
    this.existingAlertService = this.alertServiceToEdit();
    if (this.existingAlertService) {
      this.setAlertServiceForEdit(this.existingAlertService);
    } else {
      this.renderAlertServiceForm();
    }
  }

  private setAlertServiceForEdit(alertService: AlertService): void {
    // Set programmatically, so not a type change: only the user's pick sets `hadTypeChange`.
    this.model.set({
      name: alertService.name,
      enabled: alertService.enabled,
      type: alertService.attributes.type,
      level: alertService.level,
    });
    this.renderAlertServiceForm();

    // Every settings form builds its model and field tree in field initializers, so it is ready as
    // soon as `createComponent` returns and its controls pick the values up on first render.
    this.alertServiceFormRef().setValues(alertService.attributes);
  }

  protected onSendTestAlert(): void {
    this.testAlertLoading.set(true);
    const payload = this.generatePayload();

    this.api.call('alertservice.test', [toAlertServiceCreateArgs(payload)])
      .pipe(
        finalize(() => this.testAlertLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (wasAlertSent) => {
          if (wasAlertSent) {
            this.snackbar.success(this.translate.instant('Test alert sent'));
          } else {
            this.dialogService.warn(
              this.translate.instant('Failed'),
              this.translate.instant('Failed sending test alert!'),
            );
          }
        },
        error: (error: unknown) => {
          this.serverErrors.handleValidationErrors(error);
        },
      });
  }

  protected handleSubmit = (): SubmitResult => {
    const payload = this.generatePayload();

    const request$ = this.existingAlertService
      ? this.api.call('alertservice.update', [this.existingAlertService.id, toAlertServiceCreateArgs(payload)])
      : this.api.call('alertservice.create', [toAlertServiceCreateArgs(payload)]);

    return {
      request$,
      successMessage: this.translate.instant('Alert service saved'),
    };
  };

  /** Bound to the Type select's `selectionChange`, so it runs for the user's pick only. */
  protected onTypeSelected(): void {
    if (this.model().type === this.renderedType) {
      return;
    }

    this.hadTypeChange = true;
    this.renderAlertServiceForm();
  }

  private generatePayload(): AlertServiceEdit {
    const { type, ...rest } = this.model();

    return {
      ...rest,
      attributes: {
        type,
        ...this.alertServiceFormRef().getSubmitAttributes(),
      },
    };
  }

  private renderAlertServiceForm(): void {
    const type = this.model().type;
    const formClass = alertServiceForms.get(type);
    if (!formClass) {
      throw new Error(`Invalid alert service type: ${type}`);
    }

    this.renderedType = type;
    this.alertServiceContainer().clear();
    const formRef = this.alertServiceContainer().createComponent(formClass);
    this.alertServiceFormRef.set(formRef.instance);
  }
}
