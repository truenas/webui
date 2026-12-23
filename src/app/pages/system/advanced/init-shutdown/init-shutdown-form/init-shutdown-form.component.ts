import {
  ChangeDetectionStrategy, Component, computed, inject, input, signal,
} from '@angular/core';
import { form, hidden, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent, TnSelectComponent, TnFilePickerComponent,
} from '@truenas/ui-components';
import { InitShutdownScriptType, initShutdownScriptTypeLabels } from 'app/enums/init-shutdown-script-type.enum';
import { InitShutdownScriptWhen, initShutdownScriptWhenLabels } from 'app/enums/init-shutdown-script-when.enum';
import { Role } from 'app/enums/role.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextInitShutdown } from 'app/helptext/system/init-shutdown';
import { InitShutdownScript, InitShutdownScriptCreate } from 'app/interfaces/init-shutdown-script.interface';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { FilesystemService } from 'app/services/filesystem.service';

interface InitShutdownFormModel {
  comment: string;
  type: InitShutdownScriptType;
  command: string;
  script: string;
  when: InitShutdownScriptWhen | null;
  enabled: boolean;
  timeout: number | null;
}

@Component({
  selector: 'ix-init-shutdown-form',
  templateUrl: './init-shutdown-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class InitShutdownFormComponent extends IxFormHostForm<boolean, InitShutdownFormModel> {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private filesystemService = inject(FilesystemService);
  private serverErrors = inject(SignalFormErrors);

  protected readonly requiredRoles = [Role.SystemCronWrite];
  protected readonly InputType = InputType;

  /** Row to edit, supplied by the `<tn-side-panel>` host. Absent for Add. */
  readonly editScript = input<InitShutdownScript | undefined>(undefined);

  protected readonly isNew = computed(() => !this.editScript());

  /** Middleware leaves the unused one of `command` / `script` null; the model keeps strings. */
  protected readonly editData = computed(() => {
    const script = this.editScript();
    return script ? { ...script, command: script.command ?? '', script: script.script ?? '' } : null;
  });

  private readonly model = signal<InitShutdownFormModel>({
    comment: '',
    type: InitShutdownScriptType.Command,
    command: '',
    script: '',
    when: null,
    enabled: true,
    timeout: 10,
  });

  protected readonly isCommand = computed(() => this.model().type === InitShutdownScriptType.Command);

  /** `command` and `script` hide each other by type, so only the one in use is validated and sent. */
  protected readonly form = form(this.model, (path) => {
    hidden(path.command, { when: () => !this.isCommand() });
    required(path.command);
    hidden(path.script, { when: () => this.isCommand() });
    required(path.script);
    required(path.when);
    this.serverErrors.apply(path);
  });

  protected readonly typeOptions = mapToOptions(initShutdownScriptTypeLabels, this.translate);
  protected readonly whenOptions = mapToOptions(initShutdownScriptWhenLabels, this.translate);

  protected readonly tooltips = {
    type: helptextInitShutdown.typeTooltip,
    command: helptextInitShutdown.commandTooltip,
    script: helptextInitShutdown.scriptTooltip,
    when: helptextInitShutdown.whenTooltip,
    timeout: helptextInitShutdown.timeoutTooltip,
  };

  protected readonly treeNodeProvider = this.filesystemService.getFilesystemNodeProvider();

  protected handleSubmit = (event: FormSubmitEvent<InitShutdownFormModel>): SubmitResult => {
    const values = activeValue(this.form) as InitShutdownScriptCreate;
    const editingScript = this.editScript();

    return {
      request$: editingScript
        ? this.api.call('initshutdownscript.update', [editingScript.id, values])
        : this.api.call('initshutdownscript.create', [values]),
      successMessage: event.isEdit
        ? this.translate.instant('Init/Shutdown Script updated')
        : this.translate.instant('Init/Shutdown Script created'),
    };
  };
}
