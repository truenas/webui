import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  FieldTree, hidden, required, SchemaPathTree, validate, validateAsync,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnBannerComponent,
  TnButtonComponent,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnRadioComponent,
  TnRadioGroupComponent,
  TnSelectComponent,
  TnStepperNextDirective,
  TnStepperPreviousDirective, TnFilePickerComponent,
} from '@truenas/ui-components';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map, shareReplay, tap } from 'rxjs/operators';
import { DatasetType } from 'app/enums/dataset.enum';
import { NewOrExisting } from 'app/enums/new-or-existing.enum';
import { VmDeviceType, vmDiskModeLabels } from 'app/enums/vm.enum';
import { buildNormalizedFileSize } from 'app/helpers/file-size.utils';
import { singleArrayToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextVmWizard } from 'app/helptext/vm/vm-wizard/vm-wizard';
import { toVmDevice, VmDiskDevice } from 'app/interfaces/vm-device.interface';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  AnnotatedZvolOption, buildAnnotatedZvolOptions,
} from 'app/pages/vm/utils/build-annotated-zvol-options.utils';
import { FreeSpaceValidatorService } from 'app/pages/vm/utils/free-space-validator.service';
import { ImageVirtualSizeValidatorService } from 'app/pages/vm/utils/image-virtual-size-validator.service';
import { VmWizardDiskModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';
import { FilesystemService } from 'app/services/filesystem.service';

const validImageExtensions = ['.qcow2', '.qed', '.raw', '.vdi', '.vhdx', '.vmdk'];

/** How long the image size checks wait for typing in Image Source to stop. */
const imageCheckDebounceMs = 300;

/** An image conversion that failed on Save: shown under Image Source until the Disks step is edited. */
export interface ImageConversionError {
  message: string;
}

export interface DiskStepSchemaContext {
  conversionError: () => ImageConversionError | null;
}

/**
 * The rules of the Disks step, applied by the wizard: `apply(path.disk, (disk) => diskStepSchema(disk, context))`.
 * Zvol Location and Size are hidden for an existing disk, Select Existing Zvol for a new one, and Image Source
 * unless Import Image is ticked. A new zvol must fit in its location's free space. An imported image must fit in
 * the disk, whichever it is: its virtual size is asked for once per path, and a failed answer skips the check.
 */
export function diskStepSchema(path: SchemaPathTree<VmWizardDiskModel>, context: DiskStepSchemaContext): void {
  const api = inject(ApiService);
  const translate = inject(TranslateService);
  const freeSpaceValidator = inject(FreeSpaceValidatorService);
  const imageVirtualSizeValidator = inject(ImageVirtualSizeValidatorService);

  const virtualSizeCache = new Map<string, Observable<number | null>>();
  const getVirtualSize = (imagePath: string): Observable<number | null> => {
    let virtualSize$ = virtualSizeCache.get(imagePath);
    if (!virtualSize$) {
      // `shareReplay` before `catchError`: a failure resets the share, so a later edit asks again.
      virtualSize$ = api.call('vm.device.virtual_size', [{ path: imagePath }]).pipe(
        shareReplay({ bufferSize: 1, refCount: false }),
        catchError((error: unknown) => {
          // By design: If the API call fails, allow proceeding and skip validation
          console.error('Failed to get virtual size for image:', error);
          return of(null);
        }),
      );
      virtualSizeCache.set(imagePath, virtualSize$);
    }
    return virtualSize$;
  };
  const queryDataset = (datasetPath: string): Observable<WebUiQueryEntity<'pool.dataset.query'>[]> => {
    return api.query('pool.dataset.query', [['id', '=', datasetPath]]).pipe(
      catchError((error: unknown) => {
        // By design: If the dataset query fails, allow proceeding and skip validation
        console.error('Failed to query dataset for zvol:', error);
        return of([]);
      }),
    );
  };

  hidden(path.datastore, { when: ({ valueOf }) => valueOf(path.newOrExisting) !== NewOrExisting.New });
  hidden(path.volsize, { when: ({ valueOf }) => valueOf(path.newOrExisting) !== NewOrExisting.New });
  hidden(path.hdd_path, { when: ({ valueOf }) => valueOf(path.newOrExisting) === NewOrExisting.New });
  hidden(path.image_source, { when: ({ valueOf }) => !valueOf(path.import_image) });
  required(path.datastore);
  required(path.volsize);
  required(path.hdd_path);
  required(path.image_source);

  validate(path.image_source, ({ value }) => {
    const source = value().toLowerCase();
    if (!source || validImageExtensions.some((ext) => source.endsWith(ext))) {
      return null;
    }
    return {
      kind: 'invalidImageFormat',
      message: translate.instant(
        'File must be one of the following formats: {formats}',
        { formats: validImageExtensions.join(', ') },
      ),
    };
  });
  validate(path.image_source, () => {
    const error = context.conversionError();
    return error ? { kind: 'conversionFailed', message: error.message } : null;
  });

  freeSpaceValidator.validateFreeSpace({ datastore: path.datastore, volsize: path.volsize });

  validateAsync(path.volsize, {
    params: ({ value, valueOf }) => {
      return valueOf(path.import_image) ? { imageSource: valueOf(path.image_source), volsize: value() } : undefined;
    },
    debounce: imageCheckDebounceMs,
    factory: (params) => rxResource({
      params,
      stream: ({ params: { imageSource, volsize } }) => {
        return imageVirtualSizeValidator.volsizeError(imageSource, volsize, getVirtualSize);
      },
    }),
    onSuccess: (message) => (message ? { kind: 'insufficientSize', message } : null),
    onError: () => null,
  });

  validateAsync(path.hdd_path, {
    params: ({ value, valueOf }) => {
      return valueOf(path.import_image) ? { imageSource: valueOf(path.image_source), hddPath: value() } : undefined;
    },
    debounce: imageCheckDebounceMs,
    factory: (params) => rxResource({
      params,
      stream: ({ params: { imageSource, hddPath } }) => {
        return imageVirtualSizeValidator.hddPathError(imageSource, hddPath, getVirtualSize, queryDataset);
      },
    }),
    onSuccess: (message) => (message ? { kind: 'insufficientZvolSize', message } : null),
    onError: () => null,
  });
}

@Component({
  selector: 'ix-disk-step',
  templateUrl: './disk-step.component.html',
  styleUrls: ['./disk-step.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    AsyncPipe,
    signalFormImports,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnRadioComponent,
    TnRadioGroupComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TnInputComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperPreviousDirective,
    TnStepperNextDirective,
    TranslateModule,
    TnBannerComponent,
  ],
})
export class DiskStepComponent implements SummaryProvider {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private filesystemService = inject(FilesystemService);

  /** The wizard's `disk` group. Its rules are {@link diskStepSchema}. */
  readonly form = input.required<FieldTree<VmWizardDiskModel>>();

  readonly hddTypeOptions$ = of(mapToOptions(vmDiskModeLabels, this.translate));
  readonly newOrExistingOptions$ = of([
    {
      label: this.translate.instant('Create new disk image'),
      value: NewOrExisting.New,
    },
    {
      label: this.translate.instant('Use existing disk image'),
      value: NewOrExisting.Existing,
    },
  ]);

  protected readonly InputType = InputType;

  private readonly annotatedZvolOptions = signal<AnnotatedZvolOption[]>([]);

  readonly hddPathOptions$ = forkJoin([
    this.api.call('vm.device.disk_choices'),
    this.api.query('vm.device.query'),
    this.api.query('vm.query', [], { select: ['id', 'name'] }),
  ]).pipe(
    tap(([choices, allDevices, vms]) => {
      const diskDevices = allDevices.map(toVmDevice).filter(
        (device): device is VmDiskDevice => device.attributes.dtype === VmDeviceType.Disk,
      );
      this.annotatedZvolOptions.set(buildAnnotatedZvolOptions(
        choices,
        diskDevices,
        vms,
        null,
        null,
      ));
    }),
    map(() => this.annotatedZvolOptions().map((option) => ({
      label: option.label,
      value: option.value,
    }))),
    catchError(() => of([])),
  );

  readonly datastoreOptions$ = this.api
    .call('pool.filesystem_choices', [[DatasetType.Filesystem]])
    .pipe(singleArrayToOptions());

  readonly helptext = helptextVmWizard;
  readonly treeNodeProvider = this.filesystemService.getFilesystemNodeProvider({
    directoriesOnly: false,
    showHiddenFiles: false,
  });

  protected readonly isCreatingNewDisk = computed(() => this.form().newOrExisting().value() === NewOrExisting.New);
  protected readonly isImportingImage = computed(() => this.form().import_image().value());

  protected readonly selectedZvolOtherVmNames = computed(() => {
    const selectedPath = this.form().hdd_path().value();
    const match = this.annotatedZvolOptions().find((opt) => opt.value === selectedPath);
    return match?.otherVmNames ?? [];
  });

  constructor() {
    // A size the location has no room for is flagged as soon as the location is picked, before Size is touched.
    effect(() => {
      const volsize = this.form().volsize();
      if (volsize.errors().some((error) => error.kind === 'invalidFreeSpace')) {
        untracked(() => volsize.markAsTouched());
      }
    });
  }

  getSummary(): SummarySection {
    const values = this.form()().value();
    let diskDescription: string;
    if (this.isCreatingNewDisk()) {
      diskDescription = this.translate.instant('{size} {type} at {location}', {
        size: buildNormalizedFileSize(values.volsize || 0),
        type: values.hdd_type,
        location: values.datastore,
      });
    } else {
      diskDescription = this.translate.instant('{type} at {location}', {
        type: values.hdd_type,
        location: values.hdd_path,
      });
    }

    const summary: SummarySection = [
      {
        label: this.translate.instant('Disk'),
        value: this.isCreatingNewDisk()
          ? this.translate.instant('Create new disk image')
          : this.translate.instant('Use existing disk image'),
      },
      {
        label: this.translate.instant('Disk Description'),
        value: diskDescription,
      },
    ];

    if (this.isImportingImage()) {
      summary.push({
        label: this.translate.instant('Import Image'),
        value: this.translate.instant('Yes, from {source}', { source: values.image_source }),
      });
    }

    return summary;
  }
}
