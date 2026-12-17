import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, effect, input, inject, untracked,
} from '@angular/core';
import {
  disabled, FieldTree, pattern, required, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnIconComponent, TnInputComponent, TnSelectComponent,
  TnFilePickerComponent,
} from '@truenas/ui-components';
import { of, switchMap } from 'rxjs';
import { patterns } from 'app/constants/name-patterns.constant';
import { IscsiExtentType, iscsiExtentUseforMap } from 'app/enums/iscsi.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextIscsi } from 'app/helptext/sharing';
import { newOption } from 'app/interfaces/option.interface';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { IscsiWizardExtentModel, isSnapshotDisk } from 'app/pages/sharing/iscsi/iscsi-wizard/iscsi-wizard.model';
import { FilesystemService } from 'app/services/filesystem.service';
import { IscsiService } from 'app/services/iscsi.service';

/**
 * The rules of the Extent step, applied by the wizard: `apply(path.extent, extentStepSchema)`.
 * The fields of the other extent type, and the new zvol's fields unless Device is "Create New", are disabled,
 * as the Reactive step did; the wizard builds its payloads from the model.
 */
export function extentStepSchema(path: SchemaPathTree<IscsiWizardExtentModel>): void {
  required(path.name);
  pattern(path.name, patterns.targetDeviceName);
  required(path.type);

  disabled(path.disk, { when: ({ valueOf }) => valueOf(path.type) === IscsiExtentType.File });
  required(path.disk);

  disabled(path.dataset, {
    when: ({ valueOf }) => valueOf(path.type) === IscsiExtentType.File || valueOf(path.disk) !== newOption,
  });
  required(path.dataset);
  disabled(path.volsize, {
    when: ({ valueOf }) => valueOf(path.type) === IscsiExtentType.File || valueOf(path.disk) !== newOption,
  });
  required(path.volsize);

  disabled(path.path, { when: ({ valueOf }) => valueOf(path.type) !== IscsiExtentType.File });
  required(path.path);
  disabled(path.filesize, { when: ({ valueOf }) => valueOf(path.type) !== IscsiExtentType.File });
  required(path.filesize);

  required(path.usefor);

  // A snapshot can only be read: the step sets Read Only and this locks it.
  disabled(path.ro, { when: ({ valueOf }) => isSnapshotDisk(valueOf(path.disk)) });
}

@Component({
  selector: 'ix-extent-wizard-step',
  templateUrl: './extent-wizard-step.component.html',
  styleUrls: ['./extent-wizard-step.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnIconComponent,
    TranslateModule,
    AsyncPipe,
  ],
})
export class ExtentWizardStepComponent {
  private iscsiService = inject(IscsiService);
  private filesystemService = inject(FilesystemService);
  private translate = inject(TranslateService);

  /** The wizard's `extent` group. Its rules are {@link extentStepSchema}. */
  readonly form = input.required<FieldTree<IscsiWizardExtentModel>>();

  protected readonly InputType = InputType;
  readonly helptextSharingIscsi = helptextIscsi;
  readonly fileNodeProvider = this.filesystemService.getFilesystemNodeProvider();

  readonly typeOptions$ = of([
    { label: this.translate.instant('Device'), value: IscsiExtentType.Disk },
    { label: this.translate.instant('File'), value: IscsiExtentType.File },
  ]);

  readonly useforOptions$ = of(mapToOptions(iscsiExtentUseforMap, this.translate));

  readonly diskOptions$ = this.iscsiService.getExtentDevices()
    .pipe(
      choicesToOptions(),
      switchMap((options) => of([
        { label: this.translate.instant('Create New'), value: newOption },
        ...options,
      ])),
    );

  protected readonly isDevice = computed(() => this.form().type().value() !== IscsiExtentType.File);

  protected readonly isNewZvol = computed(() => !this.form().dataset().disabled());

  protected readonly isSnapshot = computed(() => {
    const disk = this.form().disk().value();
    return this.isDevice() && disk !== newOption && isSnapshotDisk(disk);
  });

  constructor() {
    // Picking a snapshot turns Read Only on. Picking a device again leaves it as it is, only unlocked.
    const disk = computed(() => this.form().disk().value());
    effect(() => {
      if (isSnapshotDisk(disk()) && !untracked(() => this.form().ro().value())) {
        untracked(() => this.form().ro().value.set(true));
      }
    });
  }
}
