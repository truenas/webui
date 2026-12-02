import { NetworkInterfaceAliasType } from 'app/enums/network-interface.enum';
import { NetworkInterface, NetworkInterfaceAlias } from 'app/interfaces/network-interface.interface';
import {
  extractInterfaceAddresses,
} from 'app/pages/system/network/components/interfaces-card/ip-addresses-cell/extract-interface-addresses.utils';

describe('extractInterfaceAddresses', () => {
  it('returns configured aliases', () => {
    expect(extractInterfaceAddresses({
      aliases: [
        { address: '77.23.44.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
        { address: '77.23.45.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
      ],
    } as NetworkInterface)).toEqual(['77.23.44.2/24', '77.23.45.2/24']);
  });

  it('returns state aliases for interfaces with DHCP', () => {
    expect(extractInterfaceAddresses({
      ipv4_dhcp: true,
      aliases: [] as NetworkInterfaceAlias[],
      state: {
        aliases: [
          { address: '56.23.44.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
          { address: '56.23.45.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
        ],
      },
    } as NetworkInterface)).toEqual(['56.23.44.2/24', '56.23.45.2/24']);
  });

  it('ignores state aliases for interfaces without DHCP or autoconfiguration', () => {
    expect(extractInterfaceAddresses({
      aliases: [] as NetworkInterfaceAlias[],
      state: {
        aliases: [
          { address: '56.23.44.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
        ],
      },
    } as NetworkInterface)).toEqual([]);
  });

  it('returns failover aliases', () => {
    expect(extractInterfaceAddresses({
      aliases: [] as NetworkInterfaceAlias[],
      failover_aliases: [
        { address: '33.12.44.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
        { address: '33.12.45.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
      ],
    } as NetworkInterface)).toEqual(['33.12.44.2/24', '33.12.45.2/24']);
  });

  it('returns virtual addresses marked as VIP', () => {
    expect(extractInterfaceAddresses({
      aliases: [] as NetworkInterfaceAlias[],
      failover_virtual_aliases: [
        { address: '33.10.44.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
        { address: '33.10.45.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
      ],
    } as NetworkInterface)).toEqual(['33.10.44.2/24 (VIP)', '33.10.45.2/24 (VIP)']);
  });

  it('skips non-IP aliases and lists each address once', () => {
    expect(extractInterfaceAddresses({
      ipv6_auto: true,
      aliases: [
        { address: '10.0.0.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
        { address: 'ac:1f:6b:ca:32:24', type: 'LINK' as NetworkInterfaceAliasType },
      ],
      state: {
        aliases: [
          { address: '10.0.0.2', netmask: 24, type: NetworkInterfaceAliasType.Inet },
          { address: 'fe80::1', netmask: 64, type: NetworkInterfaceAliasType.Inet6 },
        ],
      },
    } as NetworkInterface)).toEqual(['10.0.0.2/24', 'fe80::1/64']);
  });
});
