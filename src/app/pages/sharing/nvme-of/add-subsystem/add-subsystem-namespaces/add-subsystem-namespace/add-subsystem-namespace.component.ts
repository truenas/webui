import {
  ChangeDetectionStrategy, Component, output, signal,
} from '@angular/core';
import { form } from '@angular/forms/signals';
import { Role } from 'app/enums/role.enum';
import { SidePanelHostForm } from 'app/modules/slide-ins/side-panel-form.directive';
import {
  BaseNamespaceFormComponent,
} from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/base-namespace-form.component';
import { NamespaceChanges } from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/namespace-changes.interface';
import {
  emptyNamespaceModel, NamespaceFormModel, namespaceSchema, toNamespaceChanges,
} from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/namespace-form.utils';

/**
 * Collects one namespace for the Add Subsystem wizard. Unlike {@link NamespaceFormComponent} it
 * issues no API call — the wizard accumulates namespaces in its own model and creates them all
 * when the subsystem itself is created — so it implements the side-panel contract itself rather
 * than going through `<ix-form>`, whose contract is built around a submit request.
 */
@Component({
  selector: 'ix-add-subsystem-namespace',
  templateUrl: './add-subsystem-namespace.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BaseNamespaceFormComponent,
  ],
})
export class AddSubsystemNamespaceComponent implements SidePanelHostForm<NamespaceChanges> {
  /** Emits the collected namespace on Save; the wizard adds it to its list. */
  readonly closed = output<NamespaceChanges>();

  /** Gates the host-rendered footer Save. */
  readonly requiredRoles = [Role.SharingNvmeTargetWrite];

  private readonly model = signal<NamespaceFormModel>(emptyNamespaceModel());

  protected readonly form = form(this.model, namespaceSchema);

  /** Nothing is ever in flight — the changes are handed to the wizard synchronously. */
  canSubmit(): boolean {
    return !this.form().invalid();
  }

  hasUnsavedChanges(): boolean {
    return this.form().dirty();
  }

  submit(): void {
    if (!this.canSubmit()) {
      return;
    }

    this.closed.emit(toNamespaceChanges(this.model()));
  }
}
