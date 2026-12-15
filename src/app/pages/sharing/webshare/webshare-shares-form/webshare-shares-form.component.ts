import {
  ChangeDetectionStrategy, Component, OnInit, signal, inject, DestroyRef, computed, input, Injector,
} from '@angular/core';
import { rxResource, takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  disabled, form, pattern, required, validate, validateAsync,
} from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnBannerComponent, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
  TnTooltipDirective, TnFilePickerComponent,
} from '@truenas/ui-components';
import {
  Observable, of, skip, switchMap,
} from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { helptextSharingWebshare } from 'app/helptext/sharing/webshare/webshare';
import { WebShare } from 'app/interfaces/webshare-config.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebShareValidatorService } from 'app/pages/sharing/webshare/webshare-validator.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { PathConflictOptions, PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { AppState } from 'app/store';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';

export interface WebShareFormData {
  id?: number;
  name: string;
  path: string;
  isNew: boolean;
  isHomeBase?: boolean;
}

interface WebShareFormModel {
  name: string;
  path: string;
  is_home_base: boolean;
}

/** How long the path waits for typing to stop before the existence check asks the server. */
const pathCheckDebounceMs = 300;

@Component({
  selector: 'ix-webshare-shares-form',
  templateUrl: './webshare-shares-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnBannerComponent,
    TnTooltipDirective,
    TranslateModule,
  ],
  providers: [WebShareValidatorService, SignalFormErrors],
})
export class WebShareSharesFormComponent extends IxFormHostForm<boolean, WebShareFormModel> implements OnInit {
  readonly requiredRoles = [Role.SharingWebshareWrite, Role.SharingWrite];
  protected readonly helptext = helptextSharingWebshare;

  protected webShares = signal<WebShare[]>([]);

  /**
   * The ID of the share being edited, or null if creating a new share.
   * Used to exclude the current share from home share validation.
   */
  private editingShareId = signal<number | null>(null);

  /**
   * Computes the existing home share from other shares (excluding the one being edited).
   * Returns null if no other share is designated as home.
   */
  protected existingHomeShare = computed(() => {
    const excludeId = this.editingShareId();
    const shares = this.webShares();
    const otherShares = excludeId !== null
      ? shares.filter((share) => share.id !== excludeId)
      : shares;
    return otherShares.find((share) => share.is_home_base) ?? null;
  });

  /**
   * Tooltip shown on hover when home share checkbox is disabled.
   * Explains which share is already designated as home.
   */
  protected disabledHomeShareTooltip = computed(() => {
    const existing = this.existingHomeShare();
    if (existing) {
      return this.translate.instant(
        helptextSharingWebshare.validation_errors.home_share_exists,
        { name: existing.name },
      );
    }
    return '';
  });

  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private dialog = inject(DialogService);
  private validatorService = inject(WebShareValidatorService);
  private translate = inject(TranslateService);
  private filesystemService = inject(FilesystemService);

  private serverErrors = inject(SignalFormErrors);
  private injector = inject(Injector);
  private store$ = inject(Store<AppState>);
  private destroyRef = inject(DestroyRef);

  /** Edit/default data supplied by the `<tn-side-panel>` host. */
  readonly webShareData = input<WebShareFormData | undefined>(undefined);

  private formData: WebShareFormData | undefined;

  private readonly model = signal<WebShareFormModel>({
    name: '',
    path: '',
    is_home_base: false,
  });

  readonly form = form(this.model, (path) => {
    required(path.name);
    pattern(path.name, /^[a-zA-Z0-9_-]+$/);
    validate(path.name, ({ value }) => {
      return this.validatorService.nameError(value(), this.webShares(), this.editingShareId());
    });

    required(path.path);
    validate(path.path, ({ value }) => {
      return this.validatorService.pathError(value())
        ?? this.validatorService.nestingError(value(), this.webShares(), this.editingShareId());
    });
    validateAsync(path.path, {
      // Only a path that passed the checks above is worth asking the server about.
      params: ({ value }) => {
        const current = value();
        const hasLocalError = !current
          || this.validatorService.pathError(current)
          || this.validatorService.nestingError(current, this.webShares(), this.editingShareId());
        return hasLocalError ? undefined : current;
      },
      debounce: pathCheckDebounceMs,
      factory: (params) => rxResource({
        params,
        stream: ({ params: current }) => (current ? this.validatorService.checkPathExists(current) : of(null)),
      }),
      onSuccess: (error) => error ?? null,
      onError: () => null,
    });

    // Only one share can be the home share: another one already holding it locks the checkbox.
    disabled(path.is_home_base, { when: () => !!this.existingHomeShare() });

    this.serverErrors.apply(path);
  });

  get isNew(): boolean {
    return this.formData?.isNew || false;
  }

  readonly treeNodeProvider = this.filesystemService.getFilesystemNodeProvider({
    directoriesOnly: true,
    includeSnapshots: false,
  });

  ngOnInit(): void {
    this.formData = this.webShareData();

    // Set editingShareId before loading shares so the computed signal works correctly
    const shareId: number | undefined = this.formData?.id;
    this.editingShareId.set(this.formData?.isNew ? null : (shareId ?? null));

    this.loadWebShares();
    this.initializeFormData();
    // Setup auto-populate AFTER initializing form data to avoid treating
    // initialization as user editing
    this.setupPathAutoPopulate();
  }

  private initializeFormData(): void {
    const data = this.formData;
    if (data) {
      if (!data.isNew && data.name) {
        // Editing existing WebShare
        this.model.set({
          name: data.name,
          path: data.path,
          is_home_base: data.isHomeBase ?? false,
        });
      } else if (data.isNew && (data.name || data.path)) {
        // Creating new WebShare with pre-filled values
        this.model.update((model) => ({
          ...model,
          name: data.name || '',
          path: data.path || '',
        }));
      }
    }
  }

  protected handleSubmit = (): SubmitResult => {
    // The whole model, as `getRawValue()` was: a locked Home Share still sends its value.
    const values = this.model();
    const payload = {
      name: values.name,
      path: values.path,
      is_home_base: values.is_home_base,
    };

    const saveShare$ = (options: PathConflictOptions): Observable<unknown> => (this.isNew
      ? this.api.call('sharing.webshare.create', [payload, options])
      : this.api.call('sharing.webshare.update', [this.formData.id, payload, options]));
    const request$ = this.pathConflicts.confirmConflicts(
      this.api.call('sharing.webshare.path_compatibility_checks', [[payload.path]]),
    ).pipe(switchMap((options) => saveShare$(options)));

    return {
      request$,
      successMessage: this.isNew
        ? this.translate.instant('WebShare added successfully')
        : this.translate.instant('WebShare updated successfully'),
      onSuccess: () => {
        // Check if the WebShare service is enabled when adding a new share
        if (this.isNew) {
          this.store$.dispatch(checkIfServiceIsEnabled({ serviceName: ServiceName.WebShare }));
        }
      },
    };
  };

  private loadWebShares(): void {
    this.api.query('sharing.webshare.query', [])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (shares) => {
          // The name and nesting checks, and the Home Share lock, all read this.
          this.webShares.set(shares);
        },
        error: (error: unknown) => {
          this.dialog.error({
            title: this.translate.instant('Error Loading WebShares'),
            message: this.translate.instant('Could not retrieve existing WebShare configurations. Please check your connection and try again.'),
            stackTrace: error instanceof Error ? error.message : String(error),
          });
          this.closeForm();
        },
      });
  }

  /** Closes the form when hosted in a `<tn-side-panel>`. */
  private closeForm(): void {
    this.closed.emit(false);
  }

  private setupPathAutoPopulate(): void {
    // Only auto-populate for new WebShares
    if (!this.isNew) {
      return;
    }

    // Auto-populate name from path when path changes. `skip(1)` passes over the path the form opened
    // with, so a pre-filled path leaves the name as it was given.
    toObservable(computed(() => this.model().path), { injector: this.injector }).pipe(
      skip(1),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((path) => {
      // Auto-populate name only if:
      // 1. Name field is currently empty
      // 2. Path is not empty
      // This allows auto-population even if a pre-filled name was cleared by the user
      if (!this.model().name && path) {
        // Extract the last directory name from the path
        const pathParts = path.split('/').filter((part) => part);
        if (pathParts.length > 0) {
          const lastDirectoryName = pathParts[pathParts.length - 1];
          // Set the name field with the last directory name
          this.form.name().value.set(lastDirectoryName);
        }
      }
    });
  }
}
