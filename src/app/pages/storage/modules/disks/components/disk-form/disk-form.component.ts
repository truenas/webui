import {
  ChangeDetectionStrategy, Component, computed, effect, inject, input, signal,
} from '@angular/core';
import {
  disabled, form, readonly, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
  type TnSelectOption,
} from '@truenas/ui-components';
import { DiskPowerLevel } from 'app/enums/disk-power-level.enum';
import { DiskStandby } from 'app/enums/disk-standby.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { Role } from 'app/enums/role.enum';
import { helptextDisks } from 'app/helptext/storage/disks/disks';
import { Disk, DiskUpdate } from 'app/interfaces/disk.interface';
import {
  IxFormHostForm,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { translateOptions } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { EntitlementsService } from 'app/services/entitlements.service';

export type DiskFormResponse = (DiskUpdate & { identifier: string })[];

/**
 * `tn-select` derives an option's test id from a primitive `value` before falling back to the
 * label, which would collapse `option-advpowermgmt-level-127-…` down to `option-advpowermgmt-127`.
 * The legacy select ids were label-derived, so pin the extractor to keep them byte-stable.
 * Shared with the bulk-edit form, which renders the same option list.
 */
export const advPowerManagementOptionTestId = (option: TnSelectOption<DiskPowerLevel>): string => option.label;

interface DiskFormModel {
  name: string;
  serial: string;
  description: string;
  hddstandby: DiskStandby | null;
  advpowermgmt: DiskPowerLevel | null;
  passwd: string;
  clear_pw: boolean;
}

@Component({
  selector: 'ix-disk-form',
  templateUrl: 'disk-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IxFormComponent,
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class DiskFormComponent extends IxFormHostForm<DiskFormResponse, DiskFormModel> {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private entitlements = inject(EntitlementsService);
  private serverErrors = inject(SignalFormErrors);

  /** The disk being edited, supplied by the `<tn-side-panel>` host before `ngOnInit`. */
  readonly diskToEdit = input.required<Disk>();

  protected readonly requiredRoles = [Role.DiskWrite];
  protected readonly InputType = InputType;

  private readonly model = signal<DiskFormModel>({
    name: '',
    serial: '',
    description: '',
    hddstandby: null,
    advpowermgmt: null,
    passwd: '',
    clear_pw: false,
  });

  /**
   * Power-management fields are required only when the disk arrived with a value; requiring an empty one
   * would block Save on a field the user never touched.
   */
  protected readonly form = form(this.model, (path) => {
    readonly(path.name);
    readonly(path.serial);
    required(path.hddstandby, { when: () => Boolean(this.diskToEdit().hddstandby) });
    required(path.advpowermgmt, { when: () => Boolean(this.diskToEdit().advpowermgmt) });
    disabled(path.passwd, { when: ({ valueOf }) => valueOf(path.clear_pw) });
    this.serverErrors.apply(path);
  });

  protected readonly helptext = helptextDisks;
  protected readonly hddstandbyOptions = translateOptions(this.translate, helptextDisks.standbyOptions);
  protected readonly advpowermgmtOptions = translateOptions(
    this.translate,
    helptextDisks.advancedPowerManagementOptions,
  );

  protected readonly optionLabelTestId = advPowerManagementOptionTestId;

  private readonly hasSedEntitlement = this.entitlements.entitled(EntitlementFeature.Sed);
  // Entitlement alone by design (NAS-143012): an already-set SED password is not a bypass.
  protected readonly showSedSection = computed(() => Boolean(this.hasSedEntitlement()));

  constructor() {
    super();

    // Clearing the stored password drops whatever was typed as its replacement.
    effect(() => {
      if (this.form.clear_pw().value()) {
        this.form.passwd().value.set('');
      }
    });
  }

  protected readonly handleSubmit = (event: FormSubmitEvent<DiskFormModel>): SubmitResult<DiskFormResponse> => {
    const diskId = this.diskToEdit().identifier;
    const valuesDiskUpdate = this.prepareUpdate(event.allValues);

    return {
      request$: this.api.call('disk.update', [diskId, valuesDiskUpdate]),
      successMessage: this.translate.instant('Disk settings successfully saved.'),
      // The panel host forwards this to its opener, which reconciles the edited row.
      closeWith: () => [{ identifier: diskId, ...valuesDiskUpdate }],
    };
  };

  private prepareUpdate(value: DiskFormModel): DiskUpdate {
    const transformedValue: Partial<DiskFormModel> = { ...value };

    if (transformedValue.passwd === '') {
      delete transformedValue.passwd;
    }

    if (transformedValue.clear_pw) {
      transformedValue.passwd = '';
    }

    delete transformedValue.clear_pw;
    delete transformedValue.name;
    delete transformedValue.serial;

    return transformedValue;
  }
}
