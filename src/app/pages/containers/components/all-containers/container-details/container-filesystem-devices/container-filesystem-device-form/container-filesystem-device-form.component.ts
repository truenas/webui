import {
  ChangeDetectionStrategy, Component, OnInit, inject, input, signal,
} from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnFilePickerComponent,
} from '@truenas/ui-components';
import { Observable, switchMap } from 'rxjs';
import { ContainerDeviceType } from 'app/enums/container.enum';
import { Role } from 'app/enums/role.enum';
import {
  Container,
  ContainerFilesystemDevice,
} from 'app/interfaces/container.interface';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import {
  IxFormHostForm,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  validateContainerPath,
  validatePoolPath,
} from 'app/pages/containers/utils/storage-device-validators';
import { FilesystemService } from 'app/services/filesystem.service';
import { PathConflictOptions, PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';

interface FilesystemDeviceFormModel {
  source: string;
  target: string;
}

@Component({
  selector: 'ix-container-filesystem-device-form',
  styleUrls: ['./container-filesystem-device-form.component.scss'],
  templateUrl: './container-filesystem-device-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    IxFormComponent,
    TnInputComponent,
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
  ],
  providers: [SignalFormErrors],
})
export class ContainerFilesystemDeviceFormComponent
  extends IxFormHostForm<boolean, FilesystemDeviceFormModel> implements OnInit {
  private serverErrors = inject(SignalFormErrors);
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private translate = inject(TranslateService);
  private filesystem = inject(FilesystemService);

  /** The device being edited; absent when adding. Supplied by the `<tn-side-panel>` host. */
  readonly disk = input<ContainerFilesystemDevice | undefined>(undefined);
  /** The container the device belongs to. Supplied by the `<tn-side-panel>` host. */
  readonly container = input<Container | undefined>(undefined);

  /** Public because the `<tn-side-panel>` host reads it to gate its footer Save. */
  readonly requiredRoles = [Role.ContainerDeviceWrite];

  readonly fileProvider = this.filesystem.getFilesystemNodeProvider();

  private readonly model = signal<FilesystemDeviceFormModel>({ source: '', target: '' });

  protected readonly form = form(this.model, (path) => {
    required(path.source);
    validatePoolPath(path.source);
    required(path.target);
    validateContainerPath(path.target);
    this.serverErrors.apply(path);
  });

  ngOnInit(): void {
    const disk = this.disk();

    if (disk) {
      this.model.set({
        source: disk.source || '',
        target: disk.target || '',
      });
    }
  }

  protected handleSubmit = (): SubmitResult => {
    return {
      request$: this.prepareRequest(),
      successMessage: this.translate.instant('Filesystem Device was saved'),
    };
  };

  private prepareRequest(): Observable<unknown> {
    const formValue = this.model();

    const payload: ContainerFilesystemDevice = {
      dtype: ContainerDeviceType.Filesystem,
      source: formValue.source,
      target: formValue.target,
    };

    const existingDisk = this.disk();
    const saveDevice$ = (options: PathConflictOptions): Observable<unknown> => (existingDisk
      ? this.api.call('container.device.update', [existingDisk.id, {
          // `container.device.update` types `attributes` as a loose record, which an interface has no
          // index signature to satisfy; the copy is the same object as an anonymous type.
          attributes: { ...payload },
        }, options])
      : this.api.call('container.device.create', [{
          container: this.container().id,
          attributes: payload,
        }, options]));

    return this.pathConflicts.confirmConflicts(
      this.api.call('container.device.path_compatibility_checks', [[payload.source]]),
    ).pipe(switchMap((options) => saveDevice$(options)));
  }
}
