import {
  ChangeDetectionStrategy, Component, inject, signal,
} from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TnFormFieldComponent, TnFormSectionComponent, TnInputComponent } from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { WINDOW } from 'app/helpers/window.helper';
import { helptextSystemSupport as helptext } from 'app/helptext/system/support';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { ApiService } from 'app/modules/websocket/api.service';

@Component({
  selector: 'ix-license',
  templateUrl: './license.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IxFormComponent,
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class LicenseComponent extends IxFormHostForm<boolean, { license: string }> {
  private dialogService = inject(DialogService);
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private window = inject<Window>(WINDOW);
  private serverErrors = inject(SignalFormErrors);

  readonly requiredRoles = [Role.FullAdmin];

  private readonly model = signal({ license: '' });

  protected readonly form = form(this.model, (path) => {
    required(path.license);
    this.serverErrors.apply(path);
  });

  protected readonly licenseLabel = helptext.updateLicense.licensePlaceholder;

  protected handleSubmit = (): SubmitResult => ({
    request$: this.api.call('truenas.license.upload', [this.model().license]),
    successMessage: this.translate.instant('License uploaded.'),
    onSuccess: () => {
      this.dialogService.confirm({
        title: this.translate.instant(helptext.updateLicense.reloadDialogTitle),
        message: this.translate.instant(helptext.updateLicense.reloadDialogMessage),
        hideCheckbox: true,
        buttonText: this.translate.instant(helptext.updateLicense.reloadDialogAction),
        hideCancel: true,
        disableClose: true,
      }).subscribe(() => {
        this.window.location.reload();
      });
    },
  });
}
