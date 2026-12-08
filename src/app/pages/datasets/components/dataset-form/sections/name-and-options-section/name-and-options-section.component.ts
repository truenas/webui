import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input,
} from '@angular/core';
import { rxResource, takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  disabled, FieldTree, hidden, pattern, required, SchemaPathTree, validateAsync,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { delay, of, skip } from 'rxjs';
import { nameValidatorInvalidMessage, nameValidatorRegex } from 'app/constants/name-validator.constant';
import {
  DatasetCaseSensitivity, DatasetPreset, datasetPresetLabels,
} from 'app/enums/dataset.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextDatasetForm } from 'app/helptext/storage/volumes/datasets/dataset-form';
import { Dataset, DatasetCreate } from 'app/interfaces/dataset.interface';
import { DetailsItemComponent } from 'app/modules/details-table/details-item/details-item.component';
import { DetailsTableComponent } from 'app/modules/details-table/details-table.component';
import { defaultDebounceTimeMs } from 'app/modules/forms/ix-forms/ix-forms.constants';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { validateNotIn } from 'app/modules/forms/signal-forms/signal-validators';
import {
  DatasetPresetModel, NameAndOptionsModel,
} from 'app/pages/datasets/components/dataset-form/dataset-form.model';
import { validateDatasetNameLength } from 'app/pages/datasets/components/dataset-form/utils/name-length-validation';
import { SmbValidationService } from 'app/pages/sharing/smb/smb-form/smb-validator.service';

interface NameAndOptionsSchemaContext {
  parent: () => Dataset | undefined;
  existing: () => Dataset | undefined;
}

/** Whether the preset can create an SMB share along with the dataset. */
export function canCreateSmb(shareType: DatasetPreset): boolean {
  return shareType === DatasetPreset.Smb || shareType === DatasetPreset.Multiprotocol;
}

/** Whether the preset can create an NFS share along with the dataset. */
export function canCreateNfs(shareType: DatasetPreset): boolean {
  return shareType === DatasetPreset.Multiprotocol;
}

/** The names already taken under `parent`: a new dataset's name may not repeat a sibling's. */
function siblingNames(parent: Dataset | undefined): string[] {
  return (parent?.children?.map((child) => /[^/]*$/.exec(child.name)?.[0]) ?? [])
    .filter((name): name is string => name !== undefined);
}

export function nameAndOptionsSchema(
  path: SchemaPathTree<NameAndOptionsModel>,
  context: NameAndOptionsSchemaContext,
): void {
  const translate = inject(TranslateService);

  disabled(path.name, { when: () => Boolean(context.existing()) });
  required(path.name);
  pattern(path.name, nameValidatorRegex, { message: translate.instant(nameValidatorInvalidMessage) });
  validateDatasetNameLength(path.name, () => context.parent()?.name ?? '');
  validateNotIn(path.name, () => siblingNames(context.parent()), {
    caseInsensitive: () => context.parent()?.casesensitivity.value !== DatasetCaseSensitivity.Sensitive,
  });
}

/**
 * The share checkboxes and the SMB name, shown for the presets that can create them. The SMB name is
 * checked against middleware's share precheck only while an SMB share is going to be created.
 */
export function datasetPresetSchema(
  path: SchemaPathTree<DatasetPresetModel>,
  context: { shareType: () => DatasetPreset },
): void {
  const smbValidation = inject(SmbValidationService);

  hidden(path.create_nfs, { when: () => !canCreateNfs(context.shareType()) });
  hidden(path.create_smb, { when: () => !canCreateSmb(context.shareType()) });
  hidden(path.smb_name, {
    when: ({ valueOf }) => !canCreateSmb(context.shareType()) || !valueOf(path.create_smb),
  });
  required(path.smb_name);
  validateAsync(path.smb_name, {
    params: ({ value }) => value() || undefined,
    debounce: defaultDebounceTimeMs,
    factory: (name) => rxResource({
      params: name,
      stream: ({ params }) => (params ? smbValidation.checkName(params) : of(null)),
    }),
    onSuccess: (errors) => {
      const message = (errors?.customValidator as { message?: string } | undefined)?.message;
      return message ? { kind: 'customValidator', message } : null;
    },
    onError: () => null,
  });
}

/** Name and Options' part of the payload: the full path and preset on create, nothing on edit. */
export function nameAndOptionsPayload(
  value: NameAndOptionsModel,
  parent: Dataset | undefined,
  existing: Dataset | undefined,
): Partial<DatasetCreate> {
  if (existing) {
    return {};
  }

  return {
    name: value.name ? `${parent?.name}/${value.name}` : '',
    share_type: value.share_type,
  };
}

@Component({
  selector: 'ix-name-and-options',
  templateUrl: './name-and-options-section.component.html',
  styleUrls: ['./name-and-options-section.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    DetailsTableComponent,
    DetailsItemComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TranslateModule,
    TnTestIdDirective,
  ],
})
export class NameAndOptionsSectionComponent {
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  readonly form = input.required<FieldTree<NameAndOptionsModel>>();
  readonly presetForm = input.required<FieldTree<DatasetPresetModel>>();
  readonly existing = input<Dataset>();
  readonly parent = input<Dataset>();

  protected readonly datasetPresetOptions = mapToOptions(datasetPresetLabels, this.translate);

  protected readonly shareType = computed(() => this.form().share_type().value());
  protected readonly canCreateSmb = computed(() => canCreateSmb(this.shareType()));
  protected readonly canCreateNfs = computed(() => canCreateNfs(this.shareType()));

  readonly helptext = helptextDatasetForm;
  readonly DatasetPreset = DatasetPreset;

  constructor() {
    // In the constructor: `toObservable` needs an injection context.
    this.prefillSmbName();
  }

  /**
   * Picking a preset that creates an SMB share, or ticking Create SMB Share, fills SMB Name with the dataset
   * name; leaving it clears it. Only on a change, not on open, as the Reactive `valueChanges` did.
   */
  private prefillSmbName(): void {
    const smbTrigger = computed(() => ({
      shareType: this.shareType(),
      createSmb: this.presetForm().create_smb().value(),
    }));

    toObservable(smbTrigger).pipe(
      skip(1),
      delay(0),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ shareType, createSmb }) => {
      const smbName = this.presetForm().smb_name;
      if (canCreateSmb(shareType) && createSmb) {
        smbName().value.set(this.form().name().value());
        smbName().markAsTouched();
      } else {
        smbName().value.set('');
      }
    });
  }
}
