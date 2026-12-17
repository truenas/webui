import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, signal, inject, output, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { disabled, form, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { TnCheckboxComponent, TnFormSectionComponent, TnFormFieldComponent, TnInputComponent, TnTestIdDirective } from '@truenas/ui-components';
import { forkJoin } from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { helptextSystemSupport as helptext } from 'app/helptext/system/support';
import { SupportConfig, SupportConfigUpdate } from 'app/modules/feedback/interfaces/file-ticket.interface';
import {
  FormSubmitEvent,
  IxFormComponent,
  SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { validateEmail } from 'app/modules/forms/signal-forms/signal-validators';
import { WarningComponent } from 'app/modules/warning/warning.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

@Component({
  selector: 'ix-proactive',
  templateUrl: './proactive.component.html',
  styleUrls: ['./proactive.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    IxFormComponent,
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    WarningComponent,
    TranslateModule,
    TnFormSectionComponent,
  ],
  providers: [SignalFormErrors],
})
export class ProactiveComponent implements OnInit {
  private errorHandler = inject(ErrorHandlerService);
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private serverErrors = inject(SignalFormErrors);

  readonly closed = output<boolean>();

  private readonly ixForm = viewChild(IxFormComponent);

  readonly requiredRoles = [Role.SupportWrite];
  protected dataLoading = signal(false);
  protected isSupportUnavailable = signal(false);
  protected readonly initialFormSnapshot = signal<Partial<SupportConfigUpdate> | null>(null);

  private readonly model = signal<SupportConfigUpdate>({
    name: '',
    title: '',
    email: '',
    phone: '',
    enabled: false,
    secondary_name: '',
    secondary_title: '',
    secondary_email: '',
    secondary_phone: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    required(path.title);
    required(path.email);
    validateEmail(path.email);
    required(path.phone);
    required(path.secondary_name);
    required(path.secondary_title);
    required(path.secondary_email);
    validateEmail(path.secondary_email);
    required(path.secondary_phone);
    disabled(path, { when: () => this.isSupportUnavailable() });
    this.serverErrors.apply(path);
  });

  readonly helptext = helptext;

  ngOnInit(): void {
    this.loadConfig();
  }

  canSubmit(): boolean {
    return this.ixForm()?.canSubmit() ?? false;
  }

  submit(): void {
    this.ixForm()?.submit();
  }

  hasUnsavedChanges(): boolean {
    return this.ixForm()?.hasUnsavedChanges() ?? false;
  }

  protected handleSubmit = (event: FormSubmitEvent<SupportConfigUpdate>): SubmitResult => ({
    request$: this.api.call('support.update', [event.allValues]),
    successMessage: this.translate.instant(helptext.proactive.dialogMessage),
    closeWith: () => true,
  });

  private loadConfig(): void {
    this.dataLoading.set(true);

    forkJoin([
      this.api.call('support.config'),
      this.api.call('support.is_available'),
      this.api.call('support.is_available_and_enabled'),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ([config, isAvailable, isEnabled]) => {
          this.dataLoading.set(false);

          if (!isAvailable) {
            this.supportUnavailable();
            return;
          }

          this.patchFormValues(config, isEnabled);
        },
        error: (error: unknown) => {
          this.dataLoading.set(false);
          this.supportUnavailable();
          this.errorHandler.showErrorModal(error);
        },
      });
  }

  private supportUnavailable(): void {
    this.isSupportUnavailable.set(true);
  }

  /** Takes the contact fields the config has (an unset one stays empty) and the enabled state from its own call. */
  private patchFormValues(config: Partial<SupportConfig>, isEnabled: boolean): void {
    const current = this.model();
    this.model.set({
      name: config.name ?? current.name,
      title: config.title ?? current.title,
      email: config.email ?? current.email,
      phone: config.phone ?? current.phone,
      enabled: isEnabled,
      secondary_name: config.secondary_name ?? current.secondary_name,
      secondary_title: config.secondary_title ?? current.secondary_title,
      secondary_email: config.secondary_email ?? current.secondary_email,
      secondary_phone: config.secondary_phone ?? current.secondary_phone,
    });
    this.initialFormSnapshot.set({ ...this.model() });
  }
}
