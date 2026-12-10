import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, input, signal, untracked,
} from '@angular/core';
import {
  disabled, form, max, min, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnIconComponent,
  TnInputComponent,
  TnSelectComponent, TnFilePickerComponent,
} from '@truenas/ui-components';
import { pickBy, sortBy, startsWith } from 'lodash-es';
import {
  BehaviorSubject, combineLatest, Observable, of,
} from 'rxjs';
import { map } from 'rxjs/operators';
import { IscsiExtentRpm, IscsiExtentType } from 'app/enums/iscsi.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { Role } from 'app/enums/role.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { helptextIscsi } from 'app/helptext/sharing';
import { IscsiExtent, IscsiExtentUpdate, toIscsiExtentCreateArgs } from 'app/interfaces/iscsi.interface';
import { Option } from 'app/interfaces/option.interface';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { TranslateOptionsPipe } from 'app/modules/translate/translate-options/translate-options.pipe';
import { ignoreTranslation } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { IscsiService } from 'app/services/iscsi.service';

interface ExtentFormModel {
  name: string;
  comment: string;
  enabled: boolean;
  type: IscsiExtentType;
  disk: string;
  path: string;
  filesize: number | null;
  serial: string;
  product_id: string | null;
  blocksize: number;
  pblocksize: boolean;
  avail_threshold: number | null;
  insecure_tpc: boolean;
  xen: boolean;
  rpm: IscsiExtentRpm;
  ro: boolean;
}

const defaultModel: ExtentFormModel = {
  name: '',
  comment: '',
  enabled: true,
  type: IscsiExtentType.Disk,
  disk: '',
  path: mntPath,
  filesize: null,
  serial: '',
  product_id: '',
  blocksize: 512,
  pblocksize: false,
  avail_threshold: null,
  insecure_tpc: true,
  xen: false,
  rpm: IscsiExtentRpm.Ssd,
  ro: false,
};

@Component({
  selector: 'ix-extent-form',
  templateUrl: './extent-form.component.html',
  styleUrls: ['./extent-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TnIconComponent,
    TranslateModule,
    TranslateOptionsPipe,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class ExtentFormComponent extends IxFormHostForm<boolean, ExtentFormModel> implements OnInit {
  protected iscsiService = inject(IscsiService);
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private filesystemService = inject(FilesystemService);
  private serverErrors = inject(SignalFormErrors);

  /** Edit data supplied by the `<tn-side-panel>` host. */
  readonly extentData = input<IscsiExtent | undefined>(undefined);

  protected readonly InputType = InputType;

  get isNew(): boolean {
    return !this.editingExtent;
  }

  protected readonly isDevice = computed(() => this.model().type !== IscsiExtentType.File);

  protected readonly isAvailableThreshold = computed(() => startsWith(this.model().disk, 'zvol'));

  protected readonly isSnapshot = computed(() => this.isDevice() && isSnapshotDisk(this.model().disk));

  private readonly model = signal<ExtentFormModel>({ ...defaultModel });

  readonly form = form(this.model, (path) => {
    required(path.name);
    min(path.avail_threshold, 1);
    max(path.avail_threshold, 99);
    // The fields of the other type are disabled, as the Reactive form did. The payload is still built from the
    // whole model (it was `getRawValue()`) and then trimmed by type in `handleSubmit`.
    disabled(path.disk, { when: ({ valueOf }) => valueOf(path.type) === IscsiExtentType.File });
    disabled(path.path, { when: ({ valueOf }) => valueOf(path.type) === IscsiExtentType.Disk });
    disabled(path.filesize, { when: ({ valueOf }) => valueOf(path.type) === IscsiExtentType.Disk });
    // A snapshot can only be read: Read Only is set (see the constructor) and locked.
    disabled(path.ro, { when: ({ valueOf }) => isSnapshotDisk(valueOf(path.disk)) });
    this.serverErrors.apply(path);
  });

  protected editingExtent: IscsiExtent | undefined;

  private extentDiskBeingEdited$ = new BehaviorSubject<Option | undefined>(undefined);

  readonly helptext = helptextIscsi;

  protected readonly requiredRoles = [
    Role.SharingIscsiExtentWrite,
    Role.SharingIscsiWrite,
    Role.SharingWrite,
  ];

  readonly rpms$ = of(this.helptext.extent.rpmOptions);
  readonly types$ = of(this.helptext.extent.typeOptions);
  readonly blocksizes$ = of(this.helptext.extent.blocksizeOptions);
  readonly disks$ = combineLatest([
    this.iscsiService.getExtentDevices().pipe(choicesToOptions()),
    this.extentDiskBeingEdited$,
  ]).pipe(
    map(([availableOptions, extentDiskBeingEdited]) => {
      const options = [...availableOptions];
      if (extentDiskBeingEdited) {
        options.push(extentDiskBeingEdited);
      }

      return sortBy(options, ['label']);
    }),
  );

  readonly treeNodeProvider = this.filesystemService.getFilesystemNodeProvider();

  constructor() {
    super();
    // Picking a snapshot turns Read Only on. Picking a device again leaves it as it is, only unlocked.
    effect(() => {
      if (isSnapshotDisk(this.model().disk) && !untracked(() => this.model().ro)) {
        untracked(() => this.form.ro().value.set(true));
      }
    });
  }

  ngOnInit(): void {
    // Edit data arrives via the `extentData` input from the side-panel host.
    this.editingExtent = this.extentData();

    if (this.editingExtent) {
      this.setExtentForEdit(this.editingExtent);
    }
  }

  private setExtentForEdit(extent: IscsiExtent): void {
    // `patchValue` of the extent: keys the API left out keep their defaults, so every field still exists.
    const patch = pickBy(toFormModel(extent), (value) => value !== undefined);
    this.model.update((model) => patchModelValue(model, patch));

    if (extent.type === IscsiExtentType.Disk) {
      this.setExtentDisk(extent);
    }
  }

  protected handleSubmit = (): SubmitResult => {
    // The whole model, disabled fields included (Read Only while a snapshot is picked), as `getRawValue()` was.
    const values = { ...this.model() } as IscsiExtentUpdate;

    if (values.type === IscsiExtentType.Disk) {
      values.path = values.disk;
      delete values.filesize;
    } else {
      delete values.disk;
    }

    if (values.type === IscsiExtentType.File && Number(values.filesize) !== 0) {
      values.filesize = Number(values.filesize) + (values.blocksize - Number(values.filesize) % values.blocksize);
    }

    if (values.product_id === '') {
      values.product_id = null;
    }

    const request$: Observable<unknown> = this.editingExtent
      ? this.api.call('iscsi.extent.update', [this.editingExtent.id, toIscsiExtentCreateArgs(values)])
      : this.api.call('iscsi.extent.create', [toIscsiExtentCreateArgs(values)]);

    return {
      request$,
      successMessage: this.isNew
        ? this.translate.instant('Extent added')
        : this.translate.instant('Extent updated'),
    };
  };

  private setExtentDisk(extent: IscsiExtent): void {
    if (!startsWith(extent.path, 'zvol')) {
      return;
    }

    const extentDiskBeingEdited = extent.path.slice('zvol'.length + 1);
    this.extentDiskBeingEdited$.next({
      label: ignoreTranslation(extentDiskBeingEdited),
      value: extent.path,
    });
    this.model.update((model) => ({ ...model, disk: extent.path }));
  }
}

function isSnapshotDisk(disk: string | null | undefined): boolean {
  return Boolean(disk?.includes('@'));
}
