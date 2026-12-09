import {
  ChangeDetectionStrategy, Component, computed, input, inject, signal,
} from '@angular/core';
import {
  form, hidden, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnSelectComponent,
} from '@truenas/ui-components';
import {
  PosixAclTag, posixAclTagLabels, PosixPermission, posixPermissionLabels,
} from 'app/enums/posix-acl.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextAcl } from 'app/helptext/storage/volumes/datasets/dataset-acl';
import { PosixAclItem } from 'app/interfaces/acl.interface';
import { IxGroupComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-group-combobox.component';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { validatePrincipalExists } from 'app/modules/forms/signal-forms/validate-principal-exists';
import { connectAceEditor } from 'app/pages/datasets/modules/permissions/utils/connect-ace-editor.utils';

interface PosixAceModel {
  tag: PosixAclTag | null;
  user: string | null;
  group: string | null;
  permissions: Record<PosixPermission, boolean>;
  default: boolean;
}

function posixAceToModel(ace: PosixAclItem): PosixAceModel {
  const perms = ace.perms;
  return {
    tag: ace.tag,
    user: ace.tag === PosixAclTag.User ? ace.who ?? null : null,
    group: ace.tag === PosixAclTag.Group ? ace.who ?? null : null,
    default: ace.default,
    permissions: {
      [PosixPermission.Read]: !!perms[PosixPermission.Read],
      [PosixPermission.Write]: !!perms[PosixPermission.Write],
      [PosixPermission.Execute]: !!perms[PosixPermission.Execute],
    },
  };
}

function posixModelToAce(value: PosixAceModel): PosixAclItem {
  const ace = {
    tag: value.tag,
    default: value.default,
    perms: {
      [PosixPermission.Read]: value.permissions[PosixPermission.Read],
      [PosixPermission.Write]: value.permissions[PosixPermission.Write],
      [PosixPermission.Execute]: value.permissions[PosixPermission.Execute],
    },
  } as PosixAclItem;

  if (value.tag === PosixAclTag.User) {
    ace.who = value.user || undefined;
  } else if (value.tag === PosixAclTag.Group) {
    ace.who = value.group || undefined;
  }

  return ace;
}

@Component({
  selector: 'ix-edit-posix-ace',
  templateUrl: './edit-posix-ace.component.html',
  styleUrls: ['./edit-posix-ace.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    IxUserComboboxComponent,
    IxGroupComboboxComponent,
    TnCheckboxComponent,
    TranslateModule,
  ],
})
export class EditPosixAceComponent {
  private translate = inject(TranslateService);

  readonly ace = input.required<PosixAclItem>();

  private readonly model = signal<PosixAceModel>({
    tag: null,
    user: null,
    group: null,
    permissions: {
      [PosixPermission.Read]: false,
      [PosixPermission.Write]: false,
      [PosixPermission.Execute]: false,
    },
    default: false,
  });

  /** User and Group are each asked for, and must exist, only for the tag that names one. */
  protected readonly form = form(this.model, (path) => {
    hidden(path.user, { when: ({ valueOf }) => valueOf(path.tag) !== PosixAclTag.User });
    required(path.user);
    validatePrincipalExists(path.user, { kind: 'user' });
    hidden(path.group, { when: ({ valueOf }) => valueOf(path.tag) !== PosixAclTag.Group });
    required(path.group);
    validatePrincipalExists(path.group, { kind: 'group' });
  });

  protected readonly isUserTag = computed(() => this.model().tag === PosixAclTag.User);
  protected readonly isGroupTag = computed(() => this.model().tag === PosixAclTag.Group);

  readonly tags = mapToOptions(posixAclTagLabels, this.translate);
  readonly permissionOptions = mapToOptions(posixPermissionLabels, this.translate);

  readonly tooltips = {
    user: helptextAcl.userTooltip,
    group: helptextAcl.groupTooltip,
  };

  constructor() {
    connectAceEditor({
      ace: this.ace,
      model: this.model,
      form: this.form,
      toModel: posixAceToModel,
      toAce: posixModelToAce,
      whoKind: (value) => {
        if (value.tag === PosixAclTag.User) {
          return 'user';
        }
        return value.tag === PosixAclTag.Group ? 'group' : null;
      },
    });
  }
}
