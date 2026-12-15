import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, input, OnChanges, OnInit, inject, signal, untracked,
} from '@angular/core';
import {
  rxResource, takeUntilDestroyed, toObservable, toSignal,
} from '@angular/core/rxjs-interop';
import {
  disabled, form, hidden, required, validate, validateAsync,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnButtonComponent, TnFormFieldComponent, TnInputComponent, TnRadioComponent, TnRadioGroupComponent,
  TnStepperNextDirective,
  TnTestIdDirective,
} from '@truenas/ui-components';
import {
  map, Observable, of,
} from 'rxjs';
import {
  filter, switchMap, take,
} from 'rxjs/operators';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { translated } from 'app/helpers/translated.helper';
import { helptextPoolCreation } from 'app/helptext/storage/volumes/pool-creation/pool-creation';
import { Option } from 'app/interfaces/option.interface';
import { Pool } from 'app/interfaces/pool.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { defaultDebounceTimeMs } from 'app/modules/forms/ix-forms/ix-forms.constants';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { validateNotIn } from 'app/modules/forms/signal-forms/signal-validators';
import { WarningComponent } from 'app/modules/warning/warning.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { PoolWarningsComponent } from 'app/pages/storage/modules/pool-manager/components/pool-manager-wizard/components/pool-warnings/pool-warnings.component';
import { PoolWizardNameValidationService } from 'app/pages/storage/modules/pool-manager/components/pool-manager-wizard/steps/1-general-wizard-step/pool-wizard-name-validation.service';
import { EncryptionType } from 'app/pages/storage/modules/pool-manager/enums/encryption-type.enum';
import { PoolManagerStore } from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';
import { watchModel } from 'app/pages/storage/modules/pool-manager/utils/form.utils';
import { EntitlementsService } from 'app/services/entitlements.service';

interface GeneralStepModel {
  name: string;
  encryptionType: EncryptionType;
  sedPassword: string;
  sedPasswordConfirm: string;
}

const defaultModel: GeneralStepModel = {
  name: '',
  encryptionType: EncryptionType.None,
  sedPassword: '',
  sedPasswordConfirm: '',
};

@Component({
  selector: 'ix-general-wizard-step',
  templateUrl: './general-wizard-step.component.html',
  styleUrls: ['./general-wizard-step.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TnRadioComponent,
    TnRadioGroupComponent,
    PoolWarningsComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperNextDirective,
    TranslateModule,
    WarningComponent,
  ],
})
export class GeneralWizardStepComponent implements OnInit, OnChanges {
  private api = inject(ApiService);
  private entitlements = inject(EntitlementsService);
  private dialog = inject(DialogService);
  private translate = inject(TranslateService);
  private store = inject(PoolManagerStore);
  private poolWizardNameValidationService = inject(PoolWizardNameValidationService);
  private destroyRef = inject(DestroyRef);

  readonly isAddingVdevs = input(false);
  readonly pool = input<Pool | undefined>(undefined);

  protected readonly EncryptionType = EncryptionType;
  protected readonly InputType = InputType;
  protected readonly helptext = helptextPoolCreation;

  private isLoading$ = toObservable(this.store.isLoading);
  private readonly poolNames = toSignal(
    this.api.query('pool.query', [], { select: ['name'], order_by: ['name'] }).pipe(
      map((pools) => pools.map((pool) => pool.name)),
    ),
    { initialValue: [] as string[] },
  );

  private hasSedEntitlement$ = this.entitlements.entitled$(EntitlementFeature.Sed);
  /** `undefined` until middleware answers. */
  protected readonly isSedPasswordSet = toSignal(this.api.call('system.advanced.sed_global_password_is_set'));

  protected readonly hasSedCapableDisks = this.store.hasSedCapableDisks;
  protected readonly hasSedEntitlement = toSignal(this.hasSedEntitlement$, { initialValue: false });

  private readonly model = signal<GeneralStepModel>({ ...defaultModel });

  /**
   * Adding vdevs to a pool keeps its name and encryption, so the name is only checked for a new pool and the
   * encryption fields are disabled. The SED password is only asked for when no global one is set yet.
   */
  readonly form = form(this.model, (path) => {
    required(path.name);
    validateNotIn(path.name, () => (this.isAddingVdevs() ? [] : this.poolNames()));
    validateAsync(path.name, {
      params: ({ value }) => (value() && !this.isAddingVdevs() ? value() : undefined),
      debounce: defaultDebounceTimeMs,
      factory: (name) => rxResource({
        params: name,
        stream: ({ params }) => (params ? this.poolWizardNameValidationService.checkName(params) : of(null)),
      }),
      onSuccess: (message) => (message ? { kind: 'invalidPoolName', message } : null),
      onError: () => null,
    });

    disabled(path.encryptionType, { when: () => this.isAddingVdevs() });

    for (const passwordPath of [path.sedPassword, path.sedPasswordConfirm]) {
      disabled(passwordPath, { when: () => this.isAddingVdevs() });
      hidden(passwordPath, { when: ({ valueOf }) => valueOf(path.encryptionType) !== EncryptionType.Sed });
      required(passwordPath, { when: () => this.isSedPasswordSet() === false });
    }
    validate(path.sedPasswordConfirm, ({ value, valueOf }) => {
      return value() === valueOf(path.sedPassword)
        ? null
        : { kind: 'matchOther', message: this.translate.instant(helptextPoolCreation.sedPasswordsMustMatch) };
    });
  });

  /** The name's errors keyed by kind, the shape `PoolManagerValidationService` reads. */
  private readonly nameErrors = computed(() => {
    const errors = this.form.name().errors();
    return errors.length ? Object.fromEntries(errors.map((error) => [error.kind, true])) : null;
  });

  // `translated`, not a plain `computed`: the labels are composed with `instant()` in
  // TypeScript rather than piped in the template, so they would otherwise freeze at whatever was
  // loaded the first time this ran — including the raw keys, if the bundle had not been merged yet.
  protected readonly encryptionTypeOptions = translated<Option<EncryptionType>[]>((translate) => {
    const options: Option<EncryptionType>[] = [
      { label: translate.instant(helptextPoolCreation.encryptionTypeNone), value: EncryptionType.None },
      { label: translate.instant(helptextPoolCreation.encryptionTypeSoftware), value: EncryptionType.Software },
    ];

    if (this.hasSedCapableDisks() && this.hasSedEntitlement()) {
      options.push({
        label: translate.instant(helptextPoolCreation.encryptionTypeSed),
        value: EncryptionType.Sed,
      });
    }

    return options;
  });

  constructor() {
    watchModel(this.model, (value, previous) => {
      if (value.encryptionType !== previous.encryptionType) {
        this.onEncryptionTypeChanged(value.encryptionType);
      }
    });
    this.connectGeneralOptionsToStore();
  }

  ngOnChanges(): void {
    if (!this.isAddingVdevs()) {
      return;
    }

    this.model.update((model) => ({
      ...model,
      name: this.pool()?.name || '',
      // Set encryption type based on pool's SED status for disk filtering
      encryptionType: this.pool()?.all_sed ? EncryptionType.Sed : model.encryptionType,
    }));
  }

  ngOnInit(): void {
    this.initSedDefaults();

    this.store.startOver$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.resetForm();
    });
  }

  /**
   * Returns an observable that emits the default encryption type based on
   * available SED-capable disks and the SED entitlement.
   */
  private getDefaultEncryptionType$(): Observable<EncryptionType> {
    // The store loads the disks after this step is created, so wait for that load to finish before reading
    // whether any are SED-capable; reading earlier always sees the initial `false`.
    return this.isLoading$.pipe(
      filter((isLoading) => !isLoading),
      take(1),
      switchMap(() => this.hasSedEntitlement$),
      take(1),
      map((hasSedEntitlement) => {
        return (this.store.hasSedCapableDisks() && hasSedEntitlement) ? EncryptionType.Sed : EncryptionType.None;
      }),
    );
  }

  private resetForm(): void {
    // When adding VDEVs to existing pool, preserve the pool name (it's read-only)
    // When creating new pool, clear the name field
    const name = this.isAddingVdevs() ? this.pool()?.name || '' : '';

    // Reset straight away, so the step is usable while the store reloads the disks; the SED default follows
    // once they are in.
    this.form().reset({ ...defaultModel, name });
    this.applySedDefault();
  }

  private initSedDefaults(): void {
    if (this.isAddingVdevs()) {
      return;
    }

    this.applySedDefault();
  }

  /**
   * Selects SED once the disks are loaded, if any are SED-capable and the system is entitled to SED.
   *
   * The step is interactive while the disks load, so a choice the user made in the meantime is kept: the
   * default only applies to a field nobody has touched.
   */
  private applySedDefault(): void {
    this.getDefaultEncryptionType$()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((defaultEncryptionType) => {
        if (defaultEncryptionType === EncryptionType.Sed && !this.form.encryptionType().dirty()) {
          this.model.update((model) => ({ ...model, encryptionType: defaultEncryptionType }));
        }
      });
  }

  private onEncryptionTypeChanged(encryptionType: EncryptionType): void {
    // A new encryption type starts with empty, untouched password fields, so no error shows straight away.
    this.form.sedPassword().reset('');
    this.form.sedPasswordConfirm().reset('');

    if (encryptionType === EncryptionType.Software) {
      this.showSoftwareEncryptionWarning();
    }
  }

  private showSoftwareEncryptionWarning(): void {
    this.dialog
      .confirm({
        title: this.translate.instant('Warning'),
        message: this.translate.instant(helptextPoolCreation.encryptionMessage),
        buttonText: this.translate.instant('I Understand'),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (!confirmed) {
          this.model.update((model) => ({ ...model, encryptionType: EncryptionType.None }));
        }
      });
  }

  private connectGeneralOptionsToStore(): void {
    effect(() => {
      const { name, encryptionType, sedPassword } = this.model();
      const nameErrors = this.nameErrors();

      untracked(() => {
        this.store.setGeneralOptions({ name, nameErrors });

        this.store.setEncryptionOptions({
          encryptionType,
          sedPassword: encryptionType === EncryptionType.Sed ? sedPassword : null,
        });
      });
    });
  }
}
