import {
  ChangeDetectionStrategy, Component, input, output,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { TnDividerComponent, TnFormSectionComponent, TnTestIdDirective } from '@truenas/ui-components';
import { AddListItemEvent, DeleteListItemEvent, DynamicWizardSchema } from 'app/interfaces/dynamic-form-schema.interface';
import { IxDynamicFormItemComponent } from 'app/modules/forms/ix-dynamic-form/components/ix-dynamic-form/ix-dynamic-form-item/ix-dynamic-form-item.component';
import { DynamicFormTree } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';

@Component({
  selector: 'ix-dynamic-wizard',
  styleUrls: ['./ix-dynamic-wizard.component.scss'],
  templateUrl: './ix-dynamic-wizard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    TnFormSectionComponent,
    TnDividerComponent,
    IxDynamicFormItemComponent,
    TranslateModule,
  ],
})

export class IxDynamicWizardComponent {
  readonly dynamicForm = input.required<DynamicFormTree>();
  readonly dynamicSection = input.required<DynamicWizardSchema[]>();
  readonly isEditMode = input<boolean>();

  readonly addListItem = output<AddListItemEvent>();
  readonly deleteListItem = output<DeleteListItemEvent>();

  addControlNext(event: AddListItemEvent): void {
    this.addListItem.emit(event);
  }

  removeControlNext(event: DeleteListItemEvent): void {
    this.deleteListItem.emit(event);
  }
}
