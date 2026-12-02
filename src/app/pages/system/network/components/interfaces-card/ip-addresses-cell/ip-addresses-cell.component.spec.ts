import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { NetworkInterfaceAliasType } from 'app/enums/network-interface.enum';
import { NetworkInterface } from 'app/interfaces/network-interface.interface';
import {
  IpAddressesCellComponent,
} from 'app/pages/system/network/components/interfaces-card/ip-addresses-cell/ip-addresses-cell.component';

describe('IpAddressesCellComponent', () => {
  let spectator: Spectator<IpAddressesCellComponent>;
  const createComponent = createComponentFactory({
    component: IpAddressesCellComponent,
  });

  beforeEach(() => {
    spectator = createComponent({ detectChanges: false });
  });

  it('lists each address of the interface', () => {
    spectator.setInput('row', {
      aliases: [
        { address: '77.23.44.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
      ],
      failover_virtual_aliases: [
        { address: '33.10.44.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
      ],
    } as NetworkInterface);

    const addresses = spectator.queryAll('ul li');
    expect(addresses).toHaveLength(2);
    expect(addresses[0]).toHaveText('77.23.44.2/24');
    expect(addresses[1]).toHaveText('33.10.44.2/24 (VIP)');
  });
});
