import {
  ChangeDetectionStrategy, Component, DestroyRef, inject, input,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FieldTree } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnDialog, TnFormFieldComponent, TnFormSectionComponent, TnStepperNextDirective,
  TnStepperPreviousDirective, TnFilePickerComponent,
} from '@truenas/ui-components';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { Role } from 'app/enums/role.enum';
import { helptextVmWizard } from 'app/helptext/vm/vm-wizard/vm-wizard';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { UploadIsoDialogComponent } from 'app/pages/vm/vm-wizard/upload-iso-dialog/upload-iso-dialog.component';
import { VmWizardMediaModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';
import { FilesystemService } from 'app/services/filesystem.service';

/** The Installation Media step. It has no rules: an empty path adds no CD-ROM. */
@Component({
  selector: 'ix-installation-media-step',
  styleUrls: ['./installation-media-step.component.scss'],
  templateUrl: './installation-media-step.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    TnFormSectionComponent,
    signalFormImports,
    TnFormFieldComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    FormActionsComponent,
    TnStepperPreviousDirective,
    TnStepperNextDirective,
    TranslateModule,
  ],
})
export class InstallationMediaStepComponent implements SummaryProvider {
  private translate = inject(TranslateService);
  private filesystemService = inject(FilesystemService);
  private tnDialog = inject(TnDialog);
  private destroyRef = inject(DestroyRef);

  /** The wizard's `media` group. */
  readonly form = input.required<FieldTree<VmWizardMediaModel>>();

  readonly helptext = helptextVmWizard;
  readonly fileNodeProvider = this.filesystemService.getFilesystemNodeProvider();
  protected readonly requiredRoles = [Role.VmWrite];

  onUploadIsoClicked(): void {
    this.tnDialog.open(UploadIsoDialogComponent)
      .closed
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((newIsoPath: string | null) => {
        if (!newIsoPath) {
          return;
        }

        this.form().iso_path().value.set(newIsoPath);
      });
  }

  getSummary(): SummarySection {
    const isoPath = this.form().iso_path().value();
    if (!isoPath) {
      return [];
    }

    return [
      {
        label: this.translate.instant('Installation Media'),
        value: isoPath,
      },
    ];
  }
}
