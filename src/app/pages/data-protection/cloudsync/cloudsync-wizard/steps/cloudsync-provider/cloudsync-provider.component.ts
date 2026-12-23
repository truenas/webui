import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, Type, computed, output, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { form, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { TnButtonComponent, TnFormSectionComponent, TnStepperComponent } from '@truenas/ui-components';
import { catchError, EMPTY, filter } from 'rxjs';
import { helptextSystemCloudcredentials as helptext } from 'app/helptext/system/cloud-credentials';
import { CloudSyncCredential } from 'app/interfaces/cloudsync-credential.interface';
import { newOption } from 'app/interfaces/option.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { CloudCredentialsSelectComponent } from 'app/modules/forms/custom-selects/cloud-credentials-select/cloud-credentials-select.component';
import { addNewSelectOptionValueType } from 'app/modules/forms/custom-selects/ix-select-with-new-option.directive';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SidePanelForm } from 'app/modules/slide-ins/side-panel-form.directive';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { CloudSyncFormComponent } from 'app/pages/data-protection/cloudsync/cloudsync-form/cloudsync-form.component';
import { CloudCredentialProviderPayload, CloudCredentialService } from 'app/services/cloud-credential.service';

@Component({
  selector: 'ix-cloudsync-provider',
  templateUrl: './cloudsync-provider.component.html',
  styleUrls: ['./cloudsync-provider.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SignalFormErrors],
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    CloudCredentialsSelectComponent,
    FormActionsComponent,
    TnButtonComponent,
    TranslateModule,
  ],
})
export class CloudSyncProviderComponent implements OnInit {
  private formPanel = inject(FormSidePanelService);
  private cdr = inject(ChangeDetectorRef);
  private dialogService = inject(DialogService);
  private serverErrors = inject(SignalFormErrors);
  private translate = inject(TranslateService);
  private cloudCredentialService = inject(CloudCredentialService);
  private snackbarService = inject(SnackbarService);
  private stepper = inject(TnStepperComponent);
  private destroyRef = inject(DestroyRef);

  readonly save = output<CloudSyncCredential>();
  readonly loading = output<boolean>();

  private readonly model = signal<{ exist_credential: number | typeof newOption | null }>({ exist_credential: null });

  readonly form = form(this.model, (path) => {
    required(path.exist_credential);
    this.serverErrors.apply(path);
  });

  private readonly existCredential = computed(() => this.model().exist_credential);

  private isLoading = signal(false);

  private credentials: CloudSyncCredential[] = [];
  private existingCredential: CloudSyncCredential;

  readonly helptext = helptext;

  get areActionsDisabled(): boolean {
    return this.isLoading() || this.form().invalid() || !this.existCredential();
  }

  isDirty(): boolean {
    return this.form().dirty();
  }

  constructor() {
    this.serverErrors.connect(this.form);
    this.setFormEvents();
  }

  ngOnInit(): void {
    this.subToLoading();
    this.getExistingCredentials();
  }

  private getExistingCredentials(): void {
    this.loading.emit(true);
    this.cloudCredentialService.getCloudSyncCredentials()
      .pipe(
        catchError((error: unknown) => {
          this.loading.emit(false);
          this.serverErrors.handleValidationErrors(error);
          this.cdr.markForCheck();
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      ).subscribe({
        next: (creds) => {
          this.credentials = creds;
        },
        complete: () => {
          this.loading.emit(false);
        },
      });
  }

  private subToLoading(): void {
    this.loading.subscribe((isLoading) => this.isLoading.set(isLoading));
  }

  onSubmit(): void {
    this.save.emit(this.existingCredential);
  }

  protected onNext(): void {
    this.stepper.next();
  }

  onVerify(): void {
    if (!this.existingCredential) {
      return;
    }
    this.loading.emit(true);

    // The UI's credential bag types `provider` loosely; on the wire it is the
    // same object the typed payload describes. The cast goes with the bag when
    // the cloudsync area migrates.
    const payload = this.existingCredential.provider as unknown as CloudCredentialProviderPayload;
    this.cloudCredentialService.verifyCredential(payload).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (response) => {
        if (response.valid) {
          this.snackbarService.success(this.translate.instant('The credentials are valid.'));
        } else {
          this.dialogService.error({
            title: this.translate.instant('Error'),
            message: response.excerpt || '',
            stackTrace: response.error,
          });
        }

        this.loading.emit(false);
        this.cdr.markForCheck();
      },
      error: (error: unknown) => {
        this.loading.emit(false);
        this.serverErrors.handleValidationErrors(error);
        this.cdr.markForCheck();
      },
    });
  }

  openAdvanced(): void {
    // Swap the wizard out for the advanced form within the same panel (footered — the form's Save +
    // "Switch To Wizard" live in the panel footer).
    this.formPanel.swap(CloudSyncFormComponent as unknown as Type<SidePanelForm>, {
      title: this.translate.instant('Add Cloud Sync Task'),
      wide: true,
    });
  }

  private setFormEvents(): void {
    toObservable(this.existCredential).pipe(
      filter((currentCreds) => currentCreds != null && currentCreds.toString() !== addNewSelectOptionValueType),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((currentCreds) => {
      // A freshly created credential (via the select's "Add New") isn't in the cached list yet;
      // emitSelectedCredential re-fetches on a cache miss, so both cases funnel through it.
      this.emitSelectedCredential(currentCreds as number);
    });
  }

  private emitSelectedCredential(credsId: number): void {
    const cached = this.credentials.find((credential) => credential.id === credsId);
    if (cached) {
      this.existingCredential = cached;
      this.save.emit(this.existingCredential);
      this.cdr.markForCheck();
      return;
    }

    // The credentials cache may not be loaded yet — e.g. when the wizard is opened from the
    // dashboard, where many concurrent API calls delay this step's own credentials query. Fetch
    // before resolving so actions (Next/Verify) never operate on an undefined credential.
    this.loading.emit(true);
    this.cloudCredentialService.getCloudSyncCredentials().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (creds) => {
        this.credentials = creds;
        this.existingCredential = creds.find((credential) => credential.id === credsId);
        this.save.emit(this.existingCredential);
        this.cdr.markForCheck();
      },
      error: (error: unknown) => {
        this.loading.emit(false);
        this.serverErrors.handleValidationErrors(error);
        this.cdr.markForCheck();
      },
      complete: () => {
        this.loading.emit(false);
      },
    });
  }
}
