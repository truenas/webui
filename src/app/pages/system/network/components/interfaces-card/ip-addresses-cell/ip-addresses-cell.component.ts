import {
  ChangeDetectionStrategy, Component, computed, input,
} from '@angular/core';
import { NetworkInterface } from 'app/interfaces/network-interface.interface';
import {
  extractInterfaceAddresses,
} from 'app/pages/system/network/components/interfaces-card/ip-addresses-cell/extract-interface-addresses.utils';

@Component({
  selector: 'ix-ip-addresses-cell',
  templateUrl: './ip-addresses-cell.component.html',
  styleUrls: ['./ip-addresses-cell.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IpAddressesCellComponent {
  readonly row = input.required<NetworkInterface>();

  protected readonly addresses = computed(() => extractInterfaceAddresses(this.row()));
}
