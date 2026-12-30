import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, ViewContainerRef, computed, viewChild,
  signal, inject, input,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, required, validate } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { combineLatest, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { Role } from 'app/enums/role.enum';
import { helptextSystemCloudcredentials as helptext } from 'app/helptext/system/cloud-credentials';
import { CloudSyncCredential } from 'app/interfaces/cloudsync-credential.interface';
import { CloudSyncProvider } from 'app/interfaces/cloudsync-provider.interface';
import { Option } from 'app/interfaces/option.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import {
  CloudProviderForm,
} from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';
import { getName, getProviderFormClass } from 'app/pages/data-protection/cloudsync/cloudsync-wizard/steps/cloudsync-provider/cloudsync-provider.common';
import { CloudCredentialPayload, CloudCredentialService } from 'app/services/cloud-credential.service';

export interface CloudCredentialFormInput {
  providers: CloudSyncProviderName[];
  existingCredential: CloudSyncCredential;
}

interface CloudCredentialsFormModel {
  name: string;
  type: CloudSyncProviderName | null;
}

// TODO: Form is partially backend driven and partially hardcoded on the frontend.
@Component({
  selector: 'ix-cloud-credentials-form',
  templateUrl: './cloud-credentials-form.component.html',
  styleUrls: ['./cloud-credentials-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    TranslateModule,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class CloudCredentialsFormComponent
  extends IxFormHostForm<CloudSyncCredential | null, CloudCredentialsFormModel>
  implements OnInit {
  private dialogService = inject(DialogService);
  private serverErrors = inject(SignalFormErrors);
  private translate = inject(TranslateService);
  private snackbarService = inject(SnackbarService);
  private cloudCredentialService = inject(CloudCredentialService);
  private destroyRef = inject(DestroyRef);

  readonly requiredRoles = [Role.CloudSyncWrite];

  /** Data supplied by the `<tn-side-panel>` host (undefined = create with no provider limit). */
  readonly editInput = input<CloudCredentialFormInput | undefined>(undefined);

  protected readonly model = signal<CloudCredentialsFormModel>({
    name: '',
    type: null,
  });

  private readonly forbiddenNames = signal<string[]>([]);

  // The form the inner `<ix-form>` owns. The provider sub-form is rendered dynamically alongside
  // it and is not part of it, so `canSubmit` / `hasUnsavedChanges` are widened below.
  protected readonly form = form(this.model, (path) => {
    required(path.type);
    required(path.name);
    validate(path.name, ({ value }) => {
      const name = value();
      if (!name || !this.forbiddenNames().includes(name)) {
        return null;
      }
      return {
        kind: 'forbidden',
        message: this.translate.instant('The name "{value}" is already in use.', { value: name }),
      };
    });
    this.serverErrors.apply(path);
  });

  /** A "Verify Credential" round-trip — neither a config load nor a save, so tracked separately. */
  private readonly isVerifying = signal(false);

  /** The provider sub-form rendered for the selected provider, kept as a signal so its validity is tracked. */
  private readonly providerFormRef = signal<CloudProviderForm | null>(null);
  private readonly providerFormValid = computed(() => this.providerFormRef()?.isValid() ?? false);

  /** The provider the sub-form was last rendered for, so only a real change re-renders it. */
  private renderedType: CloudSyncProviderName | null = this.model().type;

  /** Folds the verify round-trip into the panel's progress bar. */
  override isBusy(): boolean {
    return super.isBusy() || this.isVerifying();
  }

  /** Widened: the payload also needs the dynamic provider sub-form to be valid. */
  override canSubmit(): boolean {
    return !this.isVerifying() && this.providerFormValid() && super.canSubmit();
  }

  existingCredential: CloudSyncCredential;
  limitProviders: CloudSyncProviderName[];
  providers: CloudSyncProvider[] = [];
  providerOptions = of<Option[]>([]);
  credentials: CloudSyncCredential[] = [];

  private readonly providerFormContainer = viewChild.required('providerFormContainer', { read: ViewContainerRef });

  readonly helptext = helptext;

  /**
   * Host hook (`<tn-side-panel>` closeGuard) to confirm before discarding unsaved edits. Overrides
   * the base's single-form check to also account for the dynamic provider sub-form.
   */
  override hasUnsavedChanges(): boolean {
    return super.hasUnsavedChanges() || Boolean(this.providerForm?.isDirty());
  }

  get providerForm(): CloudProviderForm | null {
    return this.providerFormRef();
  }

  get isNew(): boolean {
    return !this.existingCredential;
  }

  get selectedProvider(): CloudSyncProvider | undefined {
    return this.providers?.find((provider) => {
      return provider.name === this.model().type;
    });
  }

  get areActionsDisabled(): boolean {
    return this.isBusy()
      || this.form().invalid()
      || !this.providerFormValid();
  }

  ngOnInit(): void {
    const data = this.editInput();
    this.existingCredential = data?.existingCredential;
    this.limitProviders = data?.providers;

    this.loadProviders();

    if (this.existingCredential) {
      this.setCredentialsForEdit();
    }
  }

  setCredentialsForEdit(): void {
    this.model.set({
      name: this.existingCredential.name,
      type: this.existingCredential.provider.type,
    });
    // Set programmatically, so not a provider change: the sub-form renders once the providers load.
    this.renderedType = this.existingCredential.provider.type;
  }

  // TODO: Errors raised by the nested provider form still surface in a modal rather than on the
  // offending control — `<ix-form>` can only map validation errors onto the group it owns.
  protected handleSubmit = (): SubmitResult<CloudSyncCredential | null, CloudSyncCredential> => ({
    request$: this.providerForm.beforeSubmit().pipe(
      switchMap(() => {
        const payload = this.preparePayload();
        return this.isNew
          ? this.cloudCredentialService.createCredential(payload)
          : this.cloudCredentialService.updateCredential(this.existingCredential.id, payload);
      }),
    ),
    successMessage: this.isNew
      ? this.translate.instant('Cloud credential added.')
      : this.translate.instant('Cloud credential updated.'),
    // Richer payload than the default boolean — hand back the saved credential so
    // `ix-cloud-credentials-select` can auto-select it.
    closeWith: (credential) => credential,
  });

  protected onVerify(): void {
    this.isVerifying.set(true);

    this.providerForm.beforeSubmit()
      .pipe(
        switchMap(() => {
          const payload = this.preparePayload();

          return this.cloudCredentialService.verifyCredential(payload.provider);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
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

          this.isVerifying.set(false);
        },
        error: (error: unknown) => {
          this.isVerifying.set(false);
          this.serverErrors.handleValidationErrors(error);
        },
      });
  }

  private preparePayload(): CloudCredentialPayload {
    const commonValues = this.model();
    return {
      name: commonValues.name,
      // Middleware declares one model per provider, discriminated on `type`.
      // This form assembles the attributes dynamically from whichever provider
      // sub-form is rendered, so which model applies is only known at runtime.
      provider: {
        ...this.providerForm.getSubmitAttributes(),
        type: commonValues.type,
      } as CloudCredentialPayload['provider'],
    };
  }

  private loadProviders(): void {
    this.loadFormConfig(
      combineLatest([
        this.cloudCredentialService.getProviders(),
        this.cloudCredentialService.getCloudSyncCredentials(),
      ]),
      ([allProviders, credentials]) => {
        const providers = this.limitProviders?.length
          ? allProviders.filter((provider) => this.limitProviders.includes(provider.name))
          : allProviders;
        this.providers = providers;
        this.providerOptions = of(
          providers.map((provider) => ({
            label: provider.title,
            value: provider.name,
          })),
        );
        this.credentials = credentials;
        // The credential being edited keeps its own name, so it is not "in use".
        this.forbiddenNames.set(
          credentials
            .filter((credential) => !this.existingCredential || credential.id !== this.existingCredential.id)
            .map((credential) => credential.name),
        );
        this.preselectOnlyProvider();
        this.renderProviderForm();
      },
    );
  }

  /** A caller that limits the form to one provider (TrueCloud Backup) leaves nothing to choose. */
  private preselectOnlyProvider(): void {
    if (!this.isNew || this.limitProviders?.length !== 1 || !this.providers.length) {
      return;
    }

    this.form.type().value.set(this.providers[0].name);
    this.setDefaultName();
  }

  /** Bound to the Provider select's `selectionChange`, so it runs for the user's pick only. */
  protected onProviderSelected(): void {
    if (this.model().type === this.renderedType) {
      return;
    }

    this.renderProviderForm();
    this.setDefaultName();
  }

  private setDefaultName(): void {
    if (!this.isNew || this.form.name().touched()) {
      return;
    }

    this.form.name().value.set(getName(this.selectedProvider?.title || '', this.forbiddenNames()));
  }

  /** Renders the sub-form for the selected provider, filled from the credential being edited if there is one. */
  private renderProviderForm(): void {
    this.renderedType = this.model().type;
    this.providerFormContainer()?.clear();
    this.providerFormRef.set(null);
    if (!this.selectedProvider) {
      return;
    }

    const formClass = getProviderFormClass(this.selectedProvider.name);
    const formRef = this.providerFormContainer().createComponent(formClass);
    formRef.instance.provider = this.selectedProvider;
    if (this.existingCredential && this.existingCredential.provider.type === this.selectedProvider.name) {
      formRef.instance.setValues(this.existingCredential.provider);
    }
    this.providerFormRef.set(formRef.instance);
  }
}
