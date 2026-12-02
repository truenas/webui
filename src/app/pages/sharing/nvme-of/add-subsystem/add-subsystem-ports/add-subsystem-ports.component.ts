import {
  ChangeDetectionStrategy, Component, computed, input,
} from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnIconButtonComponent } from '@truenas/ui-components';
import { helptextNvmeOf } from 'app/helptext/sharing/nvme-of/nvme-of';
import { NvmeOfPort } from 'app/interfaces/nvme-of.interface';
import { toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { AddPortMenuComponent } from 'app/pages/sharing/nvme-of/ports/add-port-menu/add-port-menu.component';
import { PortDescriptionComponent } from 'app/pages/sharing/nvme-of/ports/port-description/port-description.component';

@Component({
  selector: 'ix-add-subsystem-ports',
  templateUrl: './add-subsystem-ports.component.html',
  styleUrl: './add-subsystem-ports.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AddPortMenuComponent,
    TranslateModule,
    TnIconButtonComponent,
    PortDescriptionComponent,
  ],
})
export class AddSubsystemPortsComponent {
  readonly portsField = input.required<FieldTree<NvmeOfPort[]>>();

  protected readonly ports = computed(() => this.portsField()().value());

  protected readonly helptext = helptextNvmeOf;

  protected onPortAdded(port: NvmeOfPort): void {
    // Ports come from the NVMe-oF store, whose state is frozen in dev mode; the form tags its rows.
    this.setPorts([...this.ports(), toFormModel(port)]);
  }

  protected onRemovePort(portToRemove: NvmeOfPort): void {
    this.setPorts(this.ports().filter((port) => port.id !== portToRemove.id));
  }

  private setPorts(ports: NvmeOfPort[]): void {
    const field = this.portsField()();
    field.value.set(ports);
    field.markAsDirty();
  }
}
