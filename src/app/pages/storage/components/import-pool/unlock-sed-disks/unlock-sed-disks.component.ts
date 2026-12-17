import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, output, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  applyEach, form, FormRoot, required,
} from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType,
  TnButtonComponent,
  TnCheckboxComponent,
  TnCheckboxLabelDirective,
  TnFormFieldComponent,
  TnIconButtonComponent,
  TnInputComponent,
  TnSelectComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { isEqual } from 'lodash-es';
import { of } from 'rxjs';
import { filter, finalize, switchMap } from 'rxjs/operators';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { JobState } from 'app/enums/job-state.enum';
import { Role } from 'app/enums/role.enum';
import { translated } from 'app/helpers/translated.helper';
import { CoreBulkResponse } from 'app/interfaces/core-bulk.interface';
import { Job } from 'app/interfaces/job.interface';
import { Option } from 'app/interfaces/option.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { optionTestIdByLabel } from 'app/modules/forms/ix-forms/constants/tn-select-option-test-id.constant';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { LockedSedDisk } from 'app/pages/storage/components/import-pool/utils/sed-disk.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface UnlockSedDisksModel {
  globalPassword: string;
  updateGlobalSettings: boolean;
  exceptions: { diskName: string; password: string }[];
}

@Component({
  selector: 'ix-unlock-sed-disks',
  templateUrl: './unlock-sed-disks.component.html',
  styleUrls: ['./unlock-sed-disks.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    signalFormImports,
    FormRoot,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnCheckboxLabelDirective,
    FormActionsComponent,
    TnButtonComponent,
    TnIconButtonComponent,
    RequiresRolesDirective,
    TranslateModule,
  ],
})
export class UnlockSedDisksComponent {
  protected readonly InputType = InputType;

  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private dialogService = inject(DialogService);
  private api = inject(ApiService);
  private snackbar = inject(SnackbarService);
  private destroyRef = inject(DestroyRef);

  readonly lockedDisks = input.required<LockedSedDisk[]>();
  readonly globalSedPassword = input<string>('');
  readonly skip = output();
  readonly unlocked = output();

  constructor() {
    effect(() => {
      const password = this.globalSedPassword();
      if (password) {
        this.model.update((model) => ({ ...model, globalPassword: password }));
      }
    });
  }

  protected readonly Role = Role;

  protected readonly updateGlobalSettingsLabel = T('Update global settings (applies to all disks/pools)');
  protected readonly updateGlobalSettingsHint = T('Save this password to the system configuration for future use with these disks.');

  /**
   * `tn-checkbox` emits `label` as the input's `aria-label`, overriding the projected content as the
   * accessible name, so the label has to carry the hint too. Composed through a translatable pattern
   * so translators control clause order and punctuation.
   *
   * A `tn-form-field [hint]` would be the proper fix, but `tn-checkbox` doesn't consume
   * `TN_FORM_FIELD_CONTEXT` and hard-wires `aria-describedby` to its own error id, so that hint would
   * reach no screen reader. Revisit once `tn-checkbox` wires up the field context.
   */
  protected readonly updateGlobalSettingsAriaLabel = translated((translate) => translate.instant(
    '{label}. {hint}',
    {
      label: translate.instant(this.updateGlobalSettingsLabel),
      hint: translate.instant(this.updateGlobalSettingsHint),
    },
  ));

  private readonly model = signal<UnlockSedDisksModel>({
    globalPassword: '',
    updateGlobalSettings: true,
    exceptions: [],
  });

  protected readonly form = form(this.model, (path) => {
    required(path.globalPassword);
    applyEach(path.exceptions, (row) => {
      required(row.diskName);
      required(row.password);
    });
  });

  protected isUnlocking = signal(false);

  /**
   * Only the disk names feed the option lists, so typing in a password field must not hand each
   * `tn-select` a freshly built options array.
   */
  private readonly exceptionDiskNames = computed<string[]>(
    () => this.model().exceptions.map((exception) => exception.diskName),
    { equal: isEqual },
  );

  private readonly diskOptions = computed<Option[]>(() => this.lockedDisks().map((disk) => ({
    label: `${disk.name} - ${disk.model} (${disk.serial})`,
    value: disk.name,
  })));

  /**
   * How many locked disks a new exception row could still pick from: those no row has claimed,
   * less one slot for every row already added but left unpicked. Counting the blank rows matters —
   * their `diskName` is `''`, which claims no disk, so without it "Add Disk Exception" stayed
   * enabled indefinitely and the surplus rows each rendered over a "No options" dropdown.
   */
  protected readonly availableDiskCountForException = computed(() => {
    const diskNames = this.exceptionDiskNames();
    const claimedDiskNames = new Set(diskNames.filter(Boolean));
    const blankRowCount = diskNames.filter((diskName) => !diskName).length;
    const unclaimedCount = this.diskOptions()
      .filter((option) => !claimedDiskNames.has(String(option.value))).length;

    return unclaimedCount - blankRowCount;
  });

  /** Per-row option list: every disk not claimed by another row, plus the row's own selection. */
  protected readonly exceptionOptions = computed<Option[][]>(() => {
    const diskNames = this.exceptionDiskNames();
    return diskNames.map((diskName, index) => {
      const usedDiskNames = new Set(diskNames.filter((_, i) => i !== index));
      return this.diskOptions()
        .filter((option) => !usedDiskNames.has(String(option.value)) || option.value === diskName);
    });
  });

  /**
   * The option label is `<name> - <model> (<serial>)` while the value is the bare disk name, so
   * the test id is pinned to the label rather than the value, keeping the pre-migration
   * `…-<label>` tail. The select's own base carries the row position, so an option resolves to
   * `option-disk-name-<position>-<label>` — unique across rows.
   */
  protected readonly diskOptionTestIdKey = optionTestIdByLabel;

  protected addException(): void {
    if (this.availableDiskCountForException() <= 0) return;

    this.model.update((model) => ({
      ...model,
      exceptions: [...model.exceptions, { diskName: '', password: '' }],
    }));
  }

  protected removeException(index: number): void {
    this.model.update((model) => ({
      ...model,
      exceptions: model.exceptions.filter((_, i) => i !== index),
    }));
  }

  /** Consulted by the hosting {@link ImportPoolComponent}'s unsaved-changes guard. */
  hasUnsavedChanges(): boolean {
    return this.form().dirty();
  }

  protected onSkip(): void {
    this.skip.emit();
  }

  protected onSubmit(): void {
    const { globalPassword, updateGlobalSettings, exceptions } = this.model();

    const exceptionMap = new Map<string, string>();
    for (const exception of exceptions) {
      if (exception.diskName && exception.password) {
        exceptionMap.set(exception.diskName, exception.password);
      }
    }

    this.isUnlocking.set(true);

    const bulkParams: { name: string; password: string }[] = this.lockedDisks().map((disk) => ({
      name: disk.name,
      password: exceptionMap.get(disk.name) || globalPassword,
    }));

    const updateGlobalPassword$ = updateGlobalSettings
      ? this.api.call('system.advanced.update', [{ sed_passwd: globalPassword }])
      : of(null);

    updateGlobalPassword$.pipe(
      switchMap(() => this.dialogService.jobDialog(
        this.api.job('core.bulk', ['disk.unlock_sed', bulkParams.map((params) => [params])]),
        { title: this.translate.instant('Unlocking SED Disks') },
      ).afterClosed()),
      filter((job: Job<CoreBulkResponse[]>) => job.state === JobState.Success),
      finalize(() => this.isUnlocking.set(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (job: Job<CoreBulkResponse[]>) => {
        const results = job.result;
        const resultsWithIndex = results.map((result, index) => ({ result, index }));
        const errors = resultsWithIndex.filter(({ result }) => result.error !== null);
        const successCount = results.length - errors.length;

        if (errors.length === 0) {
          this.snackbar.success(this.translate.instant('All SED disks unlocked successfully'));
          this.unlocked.emit();
        } else if (successCount > 0) {
          this.snackbar.success(this.translate.instant('{count} of {total} disks unlocked successfully', {
            count: successCount,
            total: results.length,
          }));
          this.unlocked.emit();
        } else {
          const errorMessages = errors
            .map(({ result, index }) => `${bulkParams[index].name}: ${result.error}`)
            .join('\n');
          this.dialogService.error({
            title: this.translate.instant('Failed to Unlock Disks'),
            message: errorMessages,
          });
        }
      },
      error: (error: unknown) => {
        this.errorHandler.showErrorModal(error);
      },
    });
  }
}
