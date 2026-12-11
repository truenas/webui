import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, input, inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FieldTree, required, SchemaPathTree } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnFormFieldComponent, TnRadioGroupComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { of, switchMap } from 'rxjs';
import { IscsiTargetMode } from 'app/enums/iscsi.enum';
import { idNameArrayToOptions } from 'app/helpers/operators/options.operators';
import { helptextIscsi } from 'app/helptext/sharing';
import { newOption, Option } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { IscsiWizardTargetModel } from 'app/pages/sharing/iscsi/iscsi-wizard/iscsi-wizard.model';
import { IscsiService } from 'app/services/iscsi.service';
import { LicenseService } from 'app/services/license.service';

/** The rules of the Target step, applied by the wizard: `apply(path.target, targetStepSchema)`. */
export function targetStepSchema(path: SchemaPathTree<IscsiWizardTargetModel>): void {
  required(path.target);
}

@Component({
  selector: 'ix-target-wizard-step',
  templateUrl: './target-wizard-step.component.html',
  styleUrls: ['./target-wizard-step.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormFieldComponent,
    TnRadioGroupComponent,
    TnSelectComponent,
    AsyncPipe,
  ],
})
export class TargetWizardStepComponent {
  private iscsiService = inject(IscsiService);
  private translate = inject(TranslateService);
  private license = inject(LicenseService);

  /** The wizard's `target` group. Its rules are {@link targetStepSchema}. */
  readonly form = input.required<FieldTree<IscsiWizardTargetModel>>();

  readonly helptextSharingIscsi = helptextIscsi;

  readonly targetOptions$ = this.iscsiService.getTargets().pipe(
    idNameArrayToOptions(),
    // `value` mixes the numeric target ids with the `newOption` string sentinel, so the
    // tn-select option type must span both (a bare `Option<number>[]` would reject the sentinel).
    switchMap((options) => of<Option<string | number>[]>([
      { label: this.translate.instant('Create New'), value: newOption },
      ...options,
    ])),
  );

  // A stable array, not an observable: tn-radio-group takes its options synchronously, and
  // rebuilding them per change-detection pass would re-create the whole option list.
  protected readonly modeOptions: Option<IscsiTargetMode>[] = [
    { label: this.translate.instant('iSCSI'), value: IscsiTargetMode.Iscsi },
    { label: this.translate.instant('Fibre Channel'), value: IscsiTargetMode.Fc },
  ];

  readonly hasFibreChannel = toSignal(this.license.hasFibreChannel$);

  protected readonly isNewTarget = computed(() => this.form().target().value() === newOption);
}
