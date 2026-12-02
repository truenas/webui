import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input,
} from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TnButtonComponent, TnIconButtonComponent, TnTooltipDirective } from '@truenas/ui-components';
import { uniqBy } from 'lodash-es';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import {
  AddSubsystemNamespaceComponent,
} from 'app/pages/sharing/nvme-of/add-subsystem/add-subsystem-namespaces/add-subsystem-namespace/add-subsystem-namespace.component';
import { NamespaceChanges } from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/namespace-changes.interface';
import {
  NamespaceDescriptionComponent,
} from 'app/pages/sharing/nvme-of/namespaces/namespace-description/namespace-description.component';

@Component({
  selector: 'ix-add-subsystem-namespaces',
  templateUrl: './add-subsystem-namespaces.component.html',
  styleUrl: './add-subsystem-namespaces.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslateModule,
    TnButtonComponent,
    TnIconButtonComponent,
    TnTooltipDirective,
    NamespaceDescriptionComponent,
  ],
})
export class AddSubsystemNamespacesComponent {
  private formPanel = inject(FormSidePanelService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  readonly namespacesField = input.required<FieldTree<NamespaceChanges[]>>();

  protected readonly namespaces = computed(() => this.namespacesField()().value());

  protected onAddNamespace(): void {
    this.formPanel.open(AddSubsystemNamespaceComponent, {
      title: this.translate.instant('Add Namespace'),
    })
      .onSuccess((response) => {
        this.setNamespaces(uniqBy([...this.namespaces(), response], 'device_path'));
      }, this.destroyRef);
  }

  protected onDeleteNamespace(indexToRemove: number): void {
    this.setNamespaces(this.namespaces().filter((_, i) => i !== indexToRemove));
  }

  private setNamespaces(namespaces: NamespaceChanges[]): void {
    const field = this.namespacesField()();
    field.value.set(namespaces);
    field.markAsDirty();
  }
}
