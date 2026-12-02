import {
  ChangeDetectionStrategy, Component, computed, input,
} from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnIconButtonComponent, TnIconComponent, TnTooltipDirective } from '@truenas/ui-components';
import { helptextNvmeOf } from 'app/helptext/sharing/nvme-of/nvme-of';
import { NvmeOfHost } from 'app/interfaces/nvme-of.interface';
import { toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { AddHostMenuComponent } from 'app/pages/sharing/nvme-of/hosts/add-host-menu/add-host-menu.component';

@Component({
  selector: 'ix-add-subsystem-hosts',
  templateUrl: './add-subsystem-hosts.component.html',
  styleUrl: './add-subsystem-hosts.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AddHostMenuComponent,
    TranslateModule,
    TnIconComponent,
    TnTooltipDirective,
    TnIconButtonComponent,
  ],
})
export class AddSubsystemHostsComponent {
  readonly hostsField = input.required<FieldTree<NvmeOfHost[]>>();

  protected readonly hosts = computed(() => this.hostsField()().value());

  protected readonly helptext = helptextNvmeOf;

  protected onHostAdded(host: NvmeOfHost): void {
    // Hosts come from the NVMe-oF store, whose state is frozen in dev mode; the form tags its rows.
    this.setHosts([...this.hosts(), toFormModel(host)]);
  }

  protected onRemoveHost(hostToRemove: NvmeOfHost): void {
    this.setHosts(this.hosts().filter((host) => host.id !== hostToRemove.id));
  }

  private setHosts(hosts: NvmeOfHost[]): void {
    const field = this.hostsField()();
    field.value.set(hosts);
    field.markAsDirty();
  }
}
