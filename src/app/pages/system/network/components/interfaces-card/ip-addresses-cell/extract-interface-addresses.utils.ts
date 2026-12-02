import { uniq } from 'lodash-es';
import { NetworkInterfaceAliasType } from 'app/enums/network-interface.enum';
import { NetworkInterface, NetworkInterfaceAlias } from 'app/interfaces/network-interface.interface';

/**
 * The addresses the IP Addresses column shows for an interface: configured aliases,
 * DHCP or auto addresses, failover aliases and virtual IPs.
 */
export function extractInterfaceAddresses(row: NetworkInterface): string[] {
  const addresses = aliasesToAddress(row.aliases);

  if (row.ipv4_dhcp || row.ipv6_auto) {
    addresses.push(...aliasesToAddress(row.state.aliases));
  }

  if (row.hasOwnProperty('failover_aliases')) {
    addresses.push(...aliasesToAddress(row.failover_aliases));
  }

  if (row.hasOwnProperty('failover_virtual_aliases')) {
    const virtualAddresses = row.failover_virtual_aliases.map((alias) => `${alias.address}/${alias.netmask} (VIP)`);
    addresses.push(...virtualAddresses);
  }

  return uniq(addresses);
}

function aliasesToAddress(aliases: NetworkInterfaceAlias[]): string[] {
  return aliases
    .filter((alias) => alias.type?.startsWith(NetworkInterfaceAliasType.Inet))
    .map((alias) => `${alias.address}/${alias.netmask}`);
}
