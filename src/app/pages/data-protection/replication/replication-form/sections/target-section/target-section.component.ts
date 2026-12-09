import {
  ChangeDetectionStrategy, Component, computed, inject, input,
} from '@angular/core';
import {
  disabled, FieldTree, hidden, required, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
  TnFilePickerComponent,
} from '@truenas/ui-components';
import { emptyRootNode } from 'app/constants/basic-root-nodes.constant';
import { truenasDbKeyLocation } from 'app/constants/truenas-db-key-location.constant';
import { EncryptionKeyFormat, encryptionKeyFormatNames } from 'app/enums/encryption-key-format.enum';
import { lifetimeUnitNames } from 'app/enums/lifetime-unit.enum';
import { readonlyModeNames } from 'app/enums/readonly-mode.enum';
import { RetentionPolicy, retentionPolicyNames } from 'app/enums/retention-policy.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextReplication } from 'app/helptext/data-protection/replication/replication';
import { ReplicationCreate } from 'app/interfaces/replication-task.interface';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { TreeNodeProvider } from 'app/modules/forms/file-picker/tree-node-provider.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { ReplicationTargetModel } from 'app/pages/data-protection/replication/replication-form/replication-form.model';

export interface TargetSchemaContext {
  /** Whether there is a tree to pick the destination from: a remote one needs an SSH connection first. */
  hasNodeProvider: () => boolean;
}

/** The Destination section's rules, applied by the form to its `target` group. */
export function targetSchema(path: SchemaPathTree<ReplicationTargetModel>, context: TargetSchemaContext): void {
  disabled(path.target_dataset, { when: () => !context.hasNodeProvider() });
  required(path.target_dataset);

  hidden(path.encryption_key_format, {
    when: ({ valueOf }) => !valueOf(path.encryption) || valueOf(path.encryption_inherit),
  });
  required(path.encryption_key_format);

  hidden(path.lifetime_value, { when: ({ valueOf }) => valueOf(path.retention_policy) !== RetentionPolicy.Custom });
  required(path.lifetime_value);
  hidden(path.lifetime_unit, { when: ({ valueOf }) => valueOf(path.retention_policy) !== RetentionPolicy.Custom });
  required(path.lifetime_unit);
}

export interface TargetPayloadContext {
  /** A destination that could not be picked (no tree yet) is left out, as a disabled control was. */
  hasNodeProvider: boolean;
  generateHexKey: () => string;
}

/** The Destination section's part of the payload. */
export function targetPayload(
  values: ReplicationTargetModel,
  context: TargetPayloadContext,
): Partial<ReplicationCreate> {
  const payload: Partial<ReplicationCreate> = {
    target_dataset: (context.hasNodeProvider && values.target_dataset) || undefined,
    readonly: values.readonly,
    encryption: values.encryption,
    allow_from_scratch: values.allow_from_scratch,
    retention_policy: values.retention_policy,
  };

  if (values.encryption) {
    payload.encryption_inherit = values.encryption_inherit;
  }

  if (values.encryption && !values.encryption_inherit) {
    payload.encryption_key_format = values.encryption_key_format;
    payload.encryption_key_location = values.encryption_key_location_truenasdb
      ? truenasDbKeyLocation
      : values.encryption_key_location;

    if (values.encryption_key_format === EncryptionKeyFormat.Hex) {
      payload.encryption_key = values.encryption_key_generate
        ? context.generateHexKey()
        : values.encryption_key_hex;
    } else {
      payload.encryption_key = values.encryption_key_passphrase;
    }
  }

  if (values.retention_policy === RetentionPolicy.Custom) {
    payload.lifetime_value = values.lifetime_value;
    payload.lifetime_unit = values.lifetime_unit;
  } else {
    payload.lifetime_value = null;
    payload.lifetime_unit = null;
  }

  return payload;
}

@Component({
  selector: 'ix-replication-target-section',
  styleUrls: ['./target-section.component.scss'],
  templateUrl: './target-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class TargetSectionComponent {
  private translate = inject(TranslateService);

  /** The form's `target` group. */
  readonly form = input.required<FieldTree<ReplicationTargetModel>>();
  readonly allowsCustomRetentionPolicy = input(false);
  readonly nodeProvider = input<TreeNodeProvider>();
  readonly isLocal = input(false);

  protected readonly emptyRootNode = [emptyRootNode];

  protected readonly readonlyModes = mapToOptions(readonlyModeNames, this.translate);
  protected readonly encryptionKeyFormats = mapToOptions(encryptionKeyFormatNames, this.translate);
  protected readonly lifetimeUnits = mapToOptions(lifetimeUnitNames, this.translate);

  private readonly allRetentionPolicies = mapToOptions(retentionPolicyNames, this.translate);

  /** Custom retention needs a naming schema; the form moves a Custom policy back to None when it loses one. */
  protected readonly retentionPolicies = computed(() => {
    if (this.allowsCustomRetentionPolicy()) {
      return this.allRetentionPolicies;
    }
    return this.allRetentionPolicies.filter((option) => option.value !== RetentionPolicy.Custom);
  });

  protected readonly RetentionPolicy = RetentionPolicy;
  protected readonly InputType = InputType;

  protected readonly helptext = helptextReplication;

  protected readonly hasEncryption = computed(() => this.form().encryption().value());
  protected readonly hasEncryptionInherit = computed(() => this.form().encryption_inherit().value());
  protected readonly isHex = computed(() => this.form().encryption_key_format().value() === EncryptionKeyFormat.Hex);
}
