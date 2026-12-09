import {
  ChangeDetectionStrategy, Component, computed, input, inject, signal,
} from '@angular/core';
import { form, hidden, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  kebabTestSegment, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnRadioGroupComponent,
  TnSelectComponent, TnSelectOption,
} from '@truenas/ui-components';
import { fromPairs } from 'lodash-es';
import {
  NfsAclTag, nfsAclTagLabels, NfsAclType,
  nfsAclTypeLabels, NfsAdvancedFlag, nfsAdvancedFlagLabels,
  NfsAdvancedPermission, nfsAdvancedPermissionLabels,
  NfsBasicFlag, nfsBasicFlagLabels, NfsBasicPermission, nfsBasicPermissionLabels,
} from 'app/enums/nfs-acl.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextAcl } from 'app/helptext/storage/volumes/datasets/dataset-acl';
import {
  AdvancedNfsFlags,
  AdvancedNfsPermissions,
  areNfsFlagsBasic,
  areNfsPermissionsBasic,
  BasicNfsFlags,
  BasicNfsPermissions,
  NfsAclItem,
} from 'app/interfaces/acl.interface';
import { IxGroupComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-group-combobox.component';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { validatePrincipalExists } from 'app/modules/forms/signal-forms/validate-principal-exists';
import { connectAceEditor } from 'app/pages/datasets/modules/permissions/utils/connect-ace-editor.utils';
import { newNfsAce } from 'app/pages/datasets/modules/permissions/utils/new-ace.utils';
import {
  NfsFormFlagsType,
  nfsFormFlagsTypeLabels,
  NfsFormPermsType,
  nfsFormPermsTypeLabels,
} from './edit-nfs-ace-form.types';

/**
 * The test id segment of a Who option.
 *
 * The library derives it from the label, or from the value where the label normalizes to nothing (a
 * non-Latin locale), and its normalizer drops the `@`, so "Group" and "group@" would both emit
 * `option-tag-group`. Only `group@` moves, to `option-tag-group-at`; every other option follows the
 * library's own rule, so it keeps the id it already had in every locale.
 */
export function nfsAclTagOptionTestId(option: TnSelectOption): string {
  if (option.value === NfsAclTag.Group) {
    return 'group-at';
  }
  return kebabTestSegment(option.label) ? option.label : String(option.value);
}

interface NfsAceModel {
  tag: NfsAclTag;
  user: string | null;
  group: string | null;
  type: NfsAclType;
  permissionType: NfsFormPermsType;
  basicPermission: NfsBasicPermission;
  advancedPermissions: Record<NfsAdvancedPermission, boolean>;
  flagsType: NfsFormFlagsType;
  basicFlag: NfsBasicFlag;
  advancedFlags: Record<NfsAdvancedFlag, boolean>;
}

/** Builds a full boolean record for every key of the label map, reading truthiness from `source`. */
function booleanRecordFromLabels<T extends string>(
  labels: Map<T, string>,
  source: Partial<Record<T, boolean>>,
): Record<T, boolean> {
  const record = {} as Record<T, boolean>;
  for (const key of labels.keys()) {
    record[key] = !!source[key];
  }
  return record;
}

/**
 * An entry with advanced permissions or flags leaves the basic choice as it was, as the Reactive form did, so
 * switching back to Basic offers the last basic value again.
 */
function nfsAceToModel(ace: NfsAclItem, current: NfsAceModel): NfsAceModel {
  const isUserTag = ace.tag === NfsAclTag.User;
  const isGroupTag = ace.tag === NfsAclTag.UserGroup;
  const permissions = ace.perms;
  const flags = ace.flags;
  const basicPermissions = areNfsPermissionsBasic(permissions);
  const basicFlags = areNfsFlagsBasic(flags);

  return {
    tag: ace.tag,
    type: ace.type,
    user: isUserTag ? ace.who ?? null : null,
    group: isGroupTag ? ace.who ?? null : null,
    permissionType: basicPermissions ? NfsFormPermsType.Basic : NfsFormPermsType.Advanced,
    basicPermission: basicPermissions ? permissions.BASIC : current.basicPermission,
    advancedPermissions: booleanRecordFromLabels(
      nfsAdvancedPermissionLabels,
      basicPermissions ? {} : permissions as Partial<Record<NfsAdvancedPermission, boolean>>,
    ),
    flagsType: basicFlags ? NfsFormFlagsType.Basic : NfsFormFlagsType.Advanced,
    basicFlag: basicFlags ? flags.BASIC : current.basicFlag,
    advancedFlags: booleanRecordFromLabels(
      nfsAdvancedFlagLabels,
      basicFlags ? {} : flags as Partial<Record<NfsAdvancedFlag, boolean>>,
    ),
  };
}

function enabledKeys<T extends string>(record: Record<T, boolean>): Partial<Record<T, true>> {
  return fromPairs(Object.entries(record).filter(([, isOn]) => isOn).map(([key]) => [key, true])) as
    Partial<Record<T, true>>;
}

function nfsModelToAce(value: NfsAceModel): NfsAclItem {
  const ace = {
    tag: value.tag,
    type: value.type,
  } as NfsAclItem;

  if (value.tag === NfsAclTag.User) {
    ace.who = value.user || undefined;
  } else if (value.tag === NfsAclTag.UserGroup) {
    ace.who = value.group || undefined;
  }

  if (value.permissionType === NfsFormPermsType.Basic) {
    ace.perms = { BASIC: value.basicPermission || newNfsAce.perms.BASIC } as BasicNfsPermissions;
  } else {
    ace.perms = enabledKeys(value.advancedPermissions) as AdvancedNfsPermissions;
  }

  if (value.flagsType === NfsFormFlagsType.Basic) {
    ace.flags = { BASIC: value.basicFlag || newNfsAce.flags.BASIC } as BasicNfsFlags;
  } else {
    ace.flags = enabledKeys(value.advancedFlags) as AdvancedNfsFlags;
  }

  return ace;
}

@Component({
  selector: 'ix-edit-nfs-ace',
  templateUrl: './edit-nfs-ace.component.html',
  styleUrls: ['./edit-nfs-ace.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    IxUserComboboxComponent,
    IxGroupComboboxComponent,
    TnRadioGroupComponent,
    TnCheckboxComponent,
    TranslateModule,
  ],
})
export class EditNfsAceComponent {
  private translate = inject(TranslateService);

  readonly ace = input.required<NfsAclItem>();

  private readonly model = signal<NfsAceModel>({
    tag: NfsAclTag.User,
    user: null,
    group: null,
    type: NfsAclType.Allow,
    permissionType: NfsFormPermsType.Basic,
    basicPermission: newNfsAce.perms.BASIC,
    advancedPermissions: booleanRecordFromLabels(nfsAdvancedPermissionLabels, {}),
    flagsType: NfsFormFlagsType.Basic,
    basicFlag: NfsBasicFlag.Inherit,
    advancedFlags: booleanRecordFromLabels(nfsAdvancedFlagLabels, {}),
  });

  /**
   * User and Group are each asked for, and must exist, only for the tag that names one. The basic and advanced
   * halves of Permissions and Flags are shown one at a time.
   */
  protected readonly form = form(this.model, (path) => {
    hidden(path.user, { when: ({ valueOf }) => valueOf(path.tag) !== NfsAclTag.User });
    required(path.user);
    validatePrincipalExists(path.user, { kind: 'user' });
    hidden(path.group, { when: ({ valueOf }) => valueOf(path.tag) !== NfsAclTag.UserGroup });
    required(path.group);
    validatePrincipalExists(path.group, { kind: 'group' });
    hidden(path.basicPermission, {
      when: ({ valueOf }) => valueOf(path.permissionType) !== NfsFormPermsType.Basic,
    });
    hidden(path.advancedPermissions, {
      when: ({ valueOf }) => valueOf(path.permissionType) === NfsFormPermsType.Basic,
    });
    hidden(path.basicFlag, { when: ({ valueOf }) => valueOf(path.flagsType) !== NfsFormFlagsType.Basic });
    hidden(path.advancedFlags, { when: ({ valueOf }) => valueOf(path.flagsType) === NfsFormFlagsType.Basic });
  });

  readonly tags = mapToOptions(nfsAclTagLabels, this.translate);
  protected readonly tagOptionTestId = nfsAclTagOptionTestId;
  readonly aclTypes = mapToOptions(nfsAclTypeLabels, this.translate);
  readonly permissionTypes = mapToOptions(nfsFormPermsTypeLabels, this.translate);
  readonly basicPermissions = mapToOptions(nfsBasicPermissionLabels, this.translate);
  readonly advancedPermissionOptions = mapToOptions(nfsAdvancedPermissionLabels, this.translate);
  readonly flagTypes = mapToOptions(nfsFormFlagsTypeLabels, this.translate);
  readonly basicFlags = mapToOptions(nfsBasicFlagLabels, this.translate);
  readonly advancedFlagOptions = mapToOptions(nfsAdvancedFlagLabels, this.translate);

  readonly tooltips = {
    tag: helptextAcl.tagTooltip,
    user: helptextAcl.userTooltip,
    group: helptextAcl.groupTooltip,
    type: helptextAcl.typeTooltip,
    permissionType: helptextAcl.permissionTypeTooltip,
    basicPermission: helptextAcl.permissionsTooltip,
    advancedPermissions: helptextAcl.permissionsTooltip,
    flagsType: helptextAcl.flagsTypeTooltip,
    basicFlag: helptextAcl.flagsTooltip,
    advancedFlags: helptextAcl.flagsTooltip,
  };

  protected readonly isUserTag = computed(() => this.model().tag === NfsAclTag.User);
  protected readonly isGroupTag = computed(() => this.model().tag === NfsAclTag.UserGroup);
  protected readonly arePermissionsBasic = computed(() => this.model().permissionType === NfsFormPermsType.Basic);
  protected readonly areFlagsBasic = computed(() => this.model().flagsType === NfsFormFlagsType.Basic);

  constructor() {
    connectAceEditor({
      ace: this.ace,
      model: this.model,
      form: this.form,
      toModel: nfsAceToModel,
      toAce: nfsModelToAce,
      whoKind: (value) => {
        if (value.tag === NfsAclTag.User) {
          return 'user';
        }
        return value.tag === NfsAclTag.UserGroup ? 'group' : null;
      },
    });
  }
}
