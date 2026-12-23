import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnButtonToggleComponent, TnButtonToggleGroupComponent,
  TnFormFieldComponent, TnFormFieldErrorMessages, TnFormSectionComponent, TnInputComponent, TnFilePickerComponent,
} from '@truenas/ui-components';
import { datasetsRootNode, zvolsRootNode } from 'app/constants/basic-root-nodes.constant';
import { Option } from 'app/interfaces/option.interface';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { CreateZvolActionPipe } from 'app/modules/forms/file-picker/create-zvol-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { translateOptions } from 'app/modules/translate/translate.helper';
import {
  blankForDeviceType, FormNamespaceType, NamespaceFormModel,
} from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/namespace-form.utils';
import { FilesystemService } from 'app/services/filesystem.service';

/** Backs the unique `aria-labelledby` target below, so two mounted instances can't collide. */
let typeToggleLabelIdCounter = 0;

function nextTypeToggleLabelId(): string {
  typeToggleLabelIdCounter += 1;
  return `namespace-device-type-label-${typeToggleLabelIdCounter}`;
}

const typeOptions: Option[] = [
  {
    label: 'Zvol',
    value: FormNamespaceType.Zvol,
  },
  {
    label: T('Existing File'),
    value: FormNamespaceType.ExistingFile,
  },
  {
    label: T('New File'),
    value: FormNamespaceType.NewFile,
  },
];

/**
 * Renders the namespace fields of a signal form its host owns and submits itself. The host builds the
 * form over a {@link NamespaceFormModel} with `namespaceSchema` and passes it in as {@link field}. It
 * renders no `<form>`, so it nests in either host.
 */
@Component({
  selector: 'ix-base-namespace-form',
  templateUrl: './base-namespace-form.component.html',
  styleUrl: './base-namespace-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    CreateZvolActionPipe,
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnButtonToggleGroupComponent,
    TnButtonToggleComponent,
  ],
})
export class BaseNamespaceFormComponent {
  private translate = inject(TranslateService);
  private filesystemService = inject(FilesystemService);

  /** The namespace fields of the host's form. An existing namespace is already in its model. */
  readonly field = input.required<FieldTree<NamespaceFormModel>>();

  protected readonly zvolsRootNode = [zvolsRootNode];
  protected readonly zvolProvider = this.filesystemService.getFilesystemNodeProvider({
    zvolsOnly: true,
  });

  protected readonly datasetsRootNode = [datasetsRootNode];
  protected readonly directoryProvider = this.filesystemService.getFilesystemNodeProvider({ directoriesOnly: true });
  protected readonly fileProvider = this.filesystemService.getFilesystemNodeProvider();

  protected readonly FormNamespaceType = FormNamespaceType;
  protected readonly InputType = InputType;
  protected readonly typeToggleLabelId = nextTypeToggleLabelId();

  protected typeOptions = translateOptions(this.translate, typeOptions);

  /**
   * The size floor `namespaceSchema` puts on `filesize` is a byte count, so the app-wide
   * resolver would render it as "Minimum value is 1" next to an input that speaks in MiB.
   */
  protected readonly filesizeErrorMessages: TnFormFieldErrorMessages = {
    min: this.translate.instant(T('File size must be greater than 0.')),
  };

  /**
   * The picked path belongs to the old device type, and so do a new file's name and size, so a type
   * change starts the rest of the namespace over.
   */
  protected onDeviceTypeChange(type: unknown): void {
    // `tn-button-toggle-group` types its change payload as `unknown`; the toggles only carry these.
    this.field()().value.set(blankForDeviceType(type as FormNamespaceType));
  }
}
