import {
  ChangeDetectionStrategy, Component, computed, inject, input,
} from '@angular/core';
import {
  disabled, FieldContext, FieldTree, hidden, min, minLength, SchemaPathTree, validate,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { minimumPbkdf2Iterations } from 'app/constants/dataset.constants';
import { DatasetEncryptionType } from 'app/enums/dataset.enum';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { helptextDatasetForm } from 'app/helptext/storage/volumes/datasets/dataset-form';
import { Dataset, DatasetCreate } from 'app/interfaces/dataset.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { ignoreTranslation } from 'app/modules/translate/translate.helper';
import { EncryptionModel } from 'app/pages/datasets/components/dataset-form/dataset-form.model';

const encryptionKeyLength = 64;

/** Whether `parent` is encrypted with a passphrase, which its children must then use too. */
export function parentHasPassphrase(parent: Dataset | undefined): boolean {
  return Boolean(parent?.encrypted && parent.key_format.value === EncryptionKeyFormat.Passphrase);
}

/**
 * Fields are hidden as the template hides them, so one the user has moved away from (a passphrase, after
 * switching to a key) no longer blocks Save. Encryption is locked under an encrypted parent.
 */
export function encryptionSchema(
  path: SchemaPathTree<EncryptionModel>,
  context: { parent: () => Dataset | undefined },
): void {
  const translate = inject(TranslateService);

  type ValueOf = FieldContext<unknown>['valueOf'];
  const isOff = (valueOf: ValueOf): boolean => valueOf(path.inherit_encryption) || !valueOf(path.encryption);
  const isPassphrase = (valueOf: ValueOf): boolean => {
    return valueOf(path.encryption_type) === DatasetEncryptionType.Passphrase;
  };

  hidden(path.encryption, { when: ({ valueOf }) => valueOf(path.inherit_encryption) });
  disabled(path.encryption, { when: () => Boolean(context.parent()?.encrypted) });
  hidden(path.encryption_type, { when: ({ valueOf }) => isOff(valueOf) || parentHasPassphrase(context.parent()) });
  hidden(path.generate_key, { when: ({ valueOf }) => isOff(valueOf) || isPassphrase(valueOf) });
  hidden(path.key, {
    when: ({ valueOf }) => isOff(valueOf) || isPassphrase(valueOf) || valueOf(path.generate_key),
  });
  const isNotPassphrase = ({ valueOf }: { valueOf: ValueOf }): boolean => isOff(valueOf) || !isPassphrase(valueOf);
  hidden(path.passphrase, { when: isNotPassphrase });
  hidden(path.confirm_passphrase, { when: isNotPassphrase });
  hidden(path.pbkdf2iters, { when: isNotPassphrase });

  validate(path.key, ({ value }) => {
    const key = value();
    if (!key || key.length === encryptionKeyLength) {
      return null;
    }
    return {
      kind: 'exactLength',
      message: translate.instant('The length must be exactly {requiredLength} (current length: {actualLength})', {
        requiredLength: encryptionKeyLength,
        actualLength: key.length,
      }),
    };
  });
  minLength(path.passphrase, 8);
  validate(path.confirm_passphrase, ({ value, valueOf }) => {
    return value() === valueOf(path.passphrase)
      ? null
      : { kind: 'matchOther', message: translate.instant('Confirm Passphrase value must match Passphrase') };
  });
  min(path.pbkdf2iters, minimumPbkdf2Iterations);
}

/** Encryption Options' part of a create payload, read from the model as the Reactive section read its controls. */
export function encryptionPayload(value: EncryptionModel): Partial<DatasetCreate> {
  if (value.inherit_encryption) {
    return {};
  }

  if (!value.encryption) {
    return { encryption: false };
  }

  const encryptionOptions: DatasetCreate['encryption_options'] = {};

  if (value.encryption_type === DatasetEncryptionType.Passphrase) {
    encryptionOptions.pbkdf2iters = value.pbkdf2iters;
    encryptionOptions.passphrase = value.passphrase;
  } else if (value.generate_key) {
    encryptionOptions.generate_key = true;
  } else {
    encryptionOptions.key = value.key;
  }

  return {
    encryption: true,
    encryption_options: encryptionOptions,
    inherit_encryption: false,
  };
}

@Component({
  selector: 'ix-encryption-section',
  templateUrl: './encryption-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class EncryptionSectionComponent {
  private translate = inject(TranslateService);

  readonly form = input.required<FieldTree<EncryptionModel>>();
  readonly parent = input<Dataset>();
  readonly advancedMode = input<boolean>();

  protected inheritEncryptionLabel = computed(() => {
    return this.parent()?.encrypted
      ? this.translate.instant('Inherit (encrypted)')
      : this.translate.instant('Inherit (non-encrypted)');
  });

  readonly helptext = helptextDatasetForm;

  protected readonly encryptionTypeOptions = [
    { label: this.translate.instant('Key'), value: DatasetEncryptionType.Default },
    { label: this.translate.instant('Passphrase'), value: DatasetEncryptionType.Passphrase },
  ];

  protected readonly ignoreTranslation = ignoreTranslation;
  protected readonly InputType = InputType;
}
