import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, input, output,
} from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnAutocompleteComponent,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormListComponent,
  TnFormListItemComponent,
  TnIconComponent,
  TnInputComponent,
  TnSelectComponent,
  TnTestIdDirective,
  TnTooltipDirective, TnFilePickerComponent,
} from '@truenas/ui-components';
import { CodeEditorLanguage } from 'app/enums/code-editor-language.enum';
import { DynamicFormSchemaType } from 'app/enums/dynamic-form-schema-type.enum';
import {
  AddListItemEvent,
  DeleteListItemEvent, DynamicFormSchemaDict, DynamicFormSchemaEnum, DynamicFormSchemaExplorer,
  DynamicFormSchemaInput,
  DynamicFormSchemaList,
  DynamicFormSchemaNode, DynamicFormSchemaSelect, DynamicFormSchemaText,
  DynamicFormSchemaUri,
} from 'app/interfaces/dynamic-form-schema.interface';
import { IxCodeEditorComponent } from 'app/modules/forms/controls/ix-code-editor/ix-code-editor.component';
import { IxIpInputWithNetmaskComponent } from 'app/modules/forms/controls/ix-ip-input-with-netmask/ix-ip-input-with-netmask.component';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { DynamicFormTree } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { fieldAt } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { SchedulerComponent } from 'app/modules/scheduler/components/scheduler/scheduler.component';

@Component({
  selector: 'ix-dynamic-form-item',
  styleUrls: ['./ix-dynamic-form-item.component.scss'],
  templateUrl: './ix-dynamic-form-item.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    // A hidden question renders nothing, but its host would still be a flex item in a list entry
    // and take a gap of its own, so hidden siblings stacked up as blank space.
    '[class.hidden]': 'isHidden()',
  },
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    TnFormListComponent,
    TnFormListItemComponent,
    signalFormImports,
    SchedulerComponent,
    TnTestIdDirective,
    TnTooltipDirective,
    TnIconComponent,
    IxCodeEditorComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnAutocompleteComponent,
    IxIpInputWithNetmaskComponent,
    TranslateModule,
    AsyncPipe,
  ],
})
export class IxDynamicFormItemComponent {
  /** The group the question is asked in: the form itself, a dict, or a list row. */
  readonly dynamicForm = input.required<DynamicFormTree>();
  readonly dynamicSchema = input.required<DynamicFormSchemaNode>();
  readonly isEditMode = input<boolean>();

  readonly addListItem = output<AddListItemEvent>();
  readonly deleteListItem = output<DeleteListItemEvent>();

  protected readonly InputType = InputType;
  protected readonly DynamicFormSchemaType = DynamicFormSchemaType;
  protected readonly CodeEditorLanguage = CodeEditorLanguage;

  /** The question's own field. `null` while the form has no such key. */
  protected readonly field = computed(() => {
    return fieldAt(this.dynamicForm() as FieldTree<unknown>, [this.dynamicSchema().controlName]);
  });

  protected readonly isHidden = computed(() => this.field()?.().hidden() ?? false);

  /** The field of a dict, as the group its attributes are asked in. */
  protected readonly group = computed(() => this.field() as DynamicFormTree);

  /** The field of a list. */
  protected readonly list = computed(() => this.field() as FieldTree<unknown[]>);

  protected readonly rows = computed(() => {
    const list = this.list();
    return list().value().map((_, index) => fieldAt(list as FieldTree<unknown>, [index]) as DynamicFormTree);
  });

  protected readonly isAllListControlsDisabled = computed(() => {
    return (this.dynamicSchema() as DynamicFormSchemaList).items.every((item) => {
      return item.editable !== undefined && item.editable !== null && !item.editable;
    });
  });

  protected addControl(): void {
    this.addListItem.emit({
      list: this.list(),
      schema: (this.dynamicSchema() as DynamicFormSchemaList).itemsSchema,
    });
  }

  protected removeControl(index: number): void {
    this.deleteListItem.emit({ list: this.list(), index });
  }

  addControlNext(event: AddListItemEvent): void {
    this.addListItem.emit(event);
  }

  removeControlNext(event: DeleteListItemEvent): void {
    this.deleteListItem.emit(event);
  }

  protected asInputSchema(schema: DynamicFormSchemaNode): DynamicFormSchemaInput {
    return schema as DynamicFormSchemaInput;
  }

  protected toInputType(inputType: string | undefined): InputType {
    switch (inputType) {
      case 'password':
        return InputType.Password;
      case 'number':
        return InputType.Number;
      default:
        return InputType.PlainText;
    }
  }

  protected asUriSchema(schema: DynamicFormSchemaNode): DynamicFormSchemaUri {
    return schema as DynamicFormSchemaUri;
  }

  protected asDictSchema(schema: DynamicFormSchemaNode): DynamicFormSchemaDict {
    return schema as DynamicFormSchemaDict;
  }

  protected asTextSchema(schema: DynamicFormSchemaNode): DynamicFormSchemaText {
    return schema as DynamicFormSchemaText;
  }

  protected asListSchema(schema: DynamicFormSchemaNode): DynamicFormSchemaList {
    return schema as DynamicFormSchemaList;
  }

  protected asSelectSchema(schema: DynamicFormSchemaNode): DynamicFormSchemaSelect {
    return schema as DynamicFormSchemaSelect;
  }

  protected asEnumSchema(schema: DynamicFormSchemaNode): DynamicFormSchemaEnum {
    return schema as DynamicFormSchemaEnum;
  }

  protected asExplorerSchema(schema: DynamicFormSchemaNode): DynamicFormSchemaExplorer {
    return schema as DynamicFormSchemaExplorer;
  }
}
