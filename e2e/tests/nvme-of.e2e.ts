/**
 * Stories: an admin creates an NVMe-oF subsystem from the Shares dashboard, changes its attachments on the details
 * page, adds and deletes a new-file namespace, adds an authenticating host, creates a port via Create New, deletes a
 * subsystem, and sets the base NQN. Associations are read back through the API, with details-page tests beside an
 * untouched second subsystem. Create New skips unless `nvmet.port.transport_address_choices` returns a static address
 * (CI is DHCP). The service is never started. RDMA and ANA are only checked unreachable; SPDK follows `NVMEOF_SPDK`.
 */
import { entitlementFeature, isNotDenied } from '../fixtures/entitlements';
import {
  ensureNvmeOfHostAbsent, ensureNvmeOfHostPresent, ensureNvmeOfPortAbsent, ensureNvmeOfPortPresent,
  ensureNvmeOfServiceStopped, ensureNvmeOfSubsystemAbsent, ensureNvmeOfSubsystemPresent, findNvmeOfHost,
  findNvmeOfNamespaces, findNvmeOfPort, findNvmeOfSubsystem, provisionLinkedNvmeOfSubsystem, readNvmeOfBaseNqn,
  readNvmeOfTcpAddressChoices, requireNvmeOfSubsystem, requireRoomOnNvmeOfCard, restoreNvmeOfBaseNqn,
  setNvmeOfAllowAnyHost, type TcpPort, zvolDevicePath,
} from '../fixtures/nvme-of';
import {
  datasetMountPath, ensureDatasetAbsent, ensureDatasetPresent, ensureZvolPresent, findDataset,
} from '../fixtures/storage';
import { findFile } from '../fixtures/virtual-machines';
import {
  addHostOnDetails, addNamespaceOnDetails, addNewFileNamespaceOnDetails, addPortOnDetails,
  createAuthenticatedHostOnDetails, createNvmeOfSubsystem, deleteFileNamespaceWithFileOnDetails,
  deleteNamespaceOnDetails, deleteNvmeOfSubsystemFromCard, openNewPortFormOnDetails,
  openNvmeOfGlobalConfiguration, openNvmeOfSubsystemDetails, removeHostOnDetails, removePortOnDetails,
  saveNewTcpPortOnDetails, saveNvmeOfBaseNqn,
} from '../flows/nvme-of';
import { nvmeOfLocators } from '../locators/nvme-of';
import type { E2eApiClient } from '../support/api/client';
import { leavingTestData, runCleanupSteps } from '../support/cleanup';
import { expect, test } from '../support/fixtures';

/** Created through the add form, never over the API — that is the thing under test. */
const createdName = 'e2e-nvme-created';

/** Provisioned over the API, for the details page and the delete to act on. */
const targetName = 'e2e-nvme-target';

/** Holds links of its own, which must survive whatever is done to the other. */
const bystanderName = 'e2e-nvme-bystander';

const subsystemNames = [createdName, targetName, bystanderName];

/** One zvol per namespace, since a zvol backs at most one. Named after what uses it. */
const zvolNames = ['e2e-nvme-ns-created', 'e2e-nvme-ns-target', 'e2e-nvme-ns-added', 'e2e-nvme-ns-bystander'];

/** The dataset a file namespace's file goes in, below the shared pool. */
const filesLeaf = 'e2e-nvme-files';

/**
 * Ports on a service id nothing else uses, so a port another feature or a person
 * made is never touched, and the Add menu's ids are known.
 */
const targetPort: TcpPort = { address: '0.0.0.0', port: 4491 };
const bystanderPort: TcpPort = { address: '0.0.0.0', port: 4492 };
const ports = [targetPort, bystanderPort];

/**
 * The service id of the port Create New makes. 4493 to 4496 belong to
 * `nvme-of-ports-hosts.e2e.ts`.
 */
const createdPortServiceId = 4497;

/** What the port form offers for TCP, read once, so a skip can say what it was. */
let tcpAddressChoices: Record<string, string>;

/**
 * The address Create New picks: `0.0.0.0` if offered, else the first offered.
 * Undefined when nothing is, and then no port is made and none is cleaned up.
 */
let createdPortAddress: string | undefined;

/** Every port a test may have made, the created one included once its address is known. */
function allPorts(): TcpPort[] {
  return createdPortAddress === undefined
    ? ports
    : [...ports, { address: createdPortAddress, port: createdPortServiceId }];
}

const targetHost = 'nqn.2014-08.org.nvmexpress:e2e-nvme-target-host';
const bystanderHost = 'nqn.2014-08.org.nvmexpress:e2e-nvme-bystander-host';
/** Created through the host form, with authentication. */
const authenticatedHost = 'nqn.2014-08.org.nvmexpress:e2e-nvme-auth-host';
const hosts = [targetHost, bystanderHost, authenticatedHost];

/**
 * What the global configuration test sets: whichever of the two differs from the
 * base NQN it finds. Two, because a run that kept its test data leaves the one it
 * set behind, and the next run reads that as the original.
 */
const firstBaseNqn = 'nqn.2011-06.com.truenas:e2e-nvme-basenqn-a';
const secondBaseNqn = 'nqn.2011-06.com.truenas:e2e-nvme-basenqn-b';

/** Read once, before any test can change it, and written back after each. */
let originalBaseNqn: string;

async function removeEverything(api: E2eApiClient, pool: string): Promise<void> {
  await runCleanupSteps([
    // Subsystems first: deleting one takes its namespaces and links with it, and a
    // zvol still behind a namespace cannot be removed.
    ...subsystemNames.map((name): [string, () => Promise<void>] => [
      `remove the NVMe-oF subsystem ${name}`, () => ensureNvmeOfSubsystemAbsent(api, name),
    ]),
    ...hosts.map((hostnqn): [string, () => Promise<void>] => [
      `remove the NVMe-oF host ${hostnqn}`, () => ensureNvmeOfHostAbsent(api, hostnqn),
    ]),
    ...allPorts().map((port): [string, () => Promise<void>] => [
      `remove the NVMe-oF port ${port.address}:${port.port}`, () => ensureNvmeOfPortAbsent(api, port),
    ]),
    ...zvolNames.map((name): [string, () => Promise<void>] => [
      `remove the zvol ${pool}/${name}`, () => ensureDatasetAbsent(api, `${pool}/${name}`),
    ]),
    [`remove the dataset ${pool}/${filesLeaf}`, () => ensureDatasetAbsent(api, `${pool}/${filesLeaf}`)],
    ['restore the NVMe-oF base NQN', () => restoreNvmeOfBaseNqn(api, originalBaseNqn)],
    ['stop the NVMe-oF service', () => ensureNvmeOfServiceStopped(api)],
  ]);
}

test.beforeAll(async ({ api }) => {
  originalBaseNqn = await readNvmeOfBaseNqn(api);
  tcpAddressChoices = await readNvmeOfTcpAddressChoices(api);
  const offered = Object.keys(tcpAddressChoices);
  createdPortAddress = offered.includes('0.0.0.0') ? '0.0.0.0' : offered[0];
});

/**
 * Removed before each test as well as after, so an interrupted run leaves the next
 * one able to start. The service is stopped because what the add form asks after
 * Save depends on it.
 */
test.beforeEach(async ({ api, pool }) => {
  await removeEverything(api, pool);
});

test.afterEach(async ({ api, pool }) => {
  if (leavingTestData(
    `the NVMe-oF subsystems ${subsystemNames.join(', ')}, their hosts, ports, zvols and files on ${pool}, and the base NQN`,
  )) {
    return;
  }

  await removeEverything(api, pool);
});

test('an admin adds a subsystem with a zvol namespace, a TCP port and one host', async ({ page, api, pool }) => {
  const zvol = `${pool}/e2e-nvme-ns-created`;
  await requireRoomOnNvmeOfCard(api, 1);
  await ensureZvolPresent(api, zvol);
  // Ports and hosts are picked from what exists; the form under test is the subsystem's.
  const port = await ensureNvmeOfPortPresent(api, targetPort);
  const host = await ensureNvmeOfHostPresent(api, targetHost);

  await createNvmeOfSubsystem(page, {
    name: createdName,
    zvol,
    port: targetPort,
    hostnqn: targetHost,
  });

  await expect(page.locator(nvmeOfLocators.card.name(createdName))).toHaveText(createdName);

  // The links are made one call each after the subsystem, so poll until the last lands.
  await expect.poll(async () => {
    const subsystem = await findNvmeOfSubsystem(api, createdName);
    return { ports: subsystem?.ports, hosts: subsystem?.hosts, namespaces: subsystem?.namespaces?.length };
  }).toEqual({ ports: [port.id], hosts: [host.id], namespaces: 1 });

  const subsystem = await requireNvmeOfSubsystem(api, createdName);
  // Unticking "Allow any host" is what makes the host link mean anything.
  expect(subsystem.allow_any_host).toBe(false);

  expect(await findNvmeOfNamespaces(api, zvolDevicePath(zvol))).toEqual([
    expect.objectContaining({ device_type: 'ZVOL', subsys: expect.objectContaining({ id: subsystem.id }) }),
  ]);
});

test('adding a namespace, port and host on the details page changes that one only', async ({ page, api, pool }) => {
  const addedZvol = `${pool}/e2e-nvme-ns-added`;
  await requireRoomOnNvmeOfCard(api, 2);
  await ensureZvolPresent(api, addedZvol);
  const target = await ensureNvmeOfSubsystemPresent(api, targetName);
  const port = await ensureNvmeOfPortPresent(api, targetPort);
  const host = await ensureNvmeOfHostPresent(api, targetHost);
  const bystanderBefore = await provisionLinkedNvmeOfSubsystem(api, {
    name: bystanderName,
    zvol: `${pool}/e2e-nvme-ns-bystander`,
    port: bystanderPort,
    hostnqn: bystanderHost,
  });

  await openNvmeOfSubsystemDetails(page, targetName);
  await addNamespaceOnDetails(page, addedZvol);
  await addPortOnDetails(page, targetPort);
  await addHostOnDetails(page, targetHost);

  await expect.poll(async () => {
    const subsystem = await findNvmeOfSubsystem(api, targetName);
    return { ports: subsystem?.ports, hosts: subsystem?.hosts };
  }).toEqual({ ports: [port.id], hosts: [host.id] });

  expect(await findNvmeOfNamespaces(api, zvolDevicePath(addedZvol))).toEqual([
    expect.objectContaining({ device_type: 'ZVOL', subsys: expect.objectContaining({ id: target.id }) }),
  ]);
  // Adding a host to a subsystem that allowed any host also restricts it to its hosts.
  expect((await requireNvmeOfSubsystem(api, targetName)).allow_any_host).toBe(false);

  expect(await requireNvmeOfSubsystem(api, bystanderName)).toMatchObject({
    ports: bystanderBefore.ports,
    hosts: bystanderBefore.hosts,
    namespaces: bystanderBefore.namespaces,
  });
});

test('removing a namespace, port and host on the details page changes that one only', async ({ page, api, pool }) => {
  const zvol = `${pool}/e2e-nvme-ns-target`;
  await requireRoomOnNvmeOfCard(api, 2);
  await provisionLinkedNvmeOfSubsystem(api, {
    name: targetName,
    zvol,
    port: targetPort,
    hostnqn: targetHost,
  });
  const bystanderBefore = await provisionLinkedNvmeOfSubsystem(api, {
    name: bystanderName,
    zvol: `${pool}/e2e-nvme-ns-bystander`,
    port: bystanderPort,
    hostnqn: bystanderHost,
  });

  await openNvmeOfSubsystemDetails(page, targetName);
  await deleteNamespaceOnDetails(page, zvolDevicePath(zvol));
  await removePortOnDetails(page, targetPort);
  await removeHostOnDetails(page, targetHost);

  await expect.poll(async () => {
    const subsystem = await findNvmeOfSubsystem(api, targetName);
    return { ports: subsystem?.ports, hosts: subsystem?.hosts, namespaces: subsystem?.namespaces };
  }).toEqual({ ports: [], hosts: [], namespaces: [] });

  // Unlinking is not deleting: the port, the host and the zvol are all still there.
  expect(await findNvmeOfPort(api, targetPort)).toBeDefined();
  expect(await findNvmeOfHost(api, targetHost)).toBeDefined();
  expect(await findDataset(api, zvol)).toBeDefined();

  expect(await requireNvmeOfSubsystem(api, bystanderName)).toMatchObject({
    ports: bystanderBefore.ports,
    hosts: bystanderBefore.hosts,
    namespaces: bystanderBefore.namespaces,
  });
});

test('an admin adds a namespace on a new file, then deletes it along with the file', async ({ page, api, pool }) => {
  const files = `${pool}/${filesLeaf}`;
  await ensureDatasetPresent(api, files);
  const target = await ensureNvmeOfSubsystemPresent(api, targetName);
  const devicePath = `${datasetMountPath(files)}/e2e-nvme-ns.img`;
  const fileBytes = 16 * 1024 * 1024;

  await openNvmeOfSubsystemDetails(page, targetName);
  await addNewFileNamespaceOnDetails(page, {
    directory: datasetMountPath(files),
    filename: 'e2e-nvme-ns.img',
    size: '16 MiB',
  });

  // The form sends the directory and filename joined, and middleware makes the file at the size typed.
  await expect.poll(() => findNvmeOfNamespaces(api, devicePath)).toEqual([
    expect.objectContaining({
      device_type: 'FILE', filesize: fileBytes, subsys: expect.objectContaining({ id: target.id }),
    }),
  ]);
  expect(await findFile(api, devicePath)).toEqual({ type: 'FILE', size: fileBytes });

  await deleteFileNamespaceWithFileOnDetails(page, devicePath);

  await expect.poll(() => findNvmeOfNamespaces(api, devicePath)).toEqual([]);
  await expect.poll(() => findFile(api, devicePath)).toBeUndefined();
});

test('a host created with Require Host Authentication is saved with its key', async ({ page, api }) => {
  await requireRoomOnNvmeOfCard(api, 1);
  const target = await ensureNvmeOfSubsystemPresent(api, targetName);
  // Restricted, so the Add menu also offers "Allow all hosts" and is a menu whatever
  // other hosts the appliance has.
  await setNvmeOfAllowAnyHost(api, { subsystemId: target.id, allowAnyHost: false });

  await openNvmeOfSubsystemDetails(page, targetName);
  await createAuthenticatedHostOnDetails(page, authenticatedHost);

  const host = await findNvmeOfHost(api, authenticatedHost);
  expect(host).toMatchObject({
    hostnqn: authenticatedHost,
    dhchap_hash: 'SHA-256',
    dhchap_key: expect.stringMatching(/^DHHC-1:/),
    // Diffie–Hellman was not asked for, so none is stored.
    dhchap_dhgroup: null,
  });

  // The form's save also links the new host to the subsystem it was opened from.
  await expect.poll(async () => (await findNvmeOfSubsystem(api, targetName))?.hosts).toEqual([host?.id]);
});

test('an admin creates a TCP port through Create New, and it is linked to the subsystem', async ({ page, api }) => {
  // The Address select lists only static addresses, so where none is configured the form cannot be saved.
  test.skip(
    createdPortAddress === undefined,
    `nvmet.port.transport_address_choices('TCP') offered no address: ${JSON.stringify(tcpAddressChoices)}`,
  );
  const created: TcpPort = { address: createdPortAddress ?? '', port: createdPortServiceId };
  await requireRoomOnNvmeOfCard(api, 1);
  await ensureNvmeOfSubsystemPresent(api, targetName);
  // An existing port the subsystem does not use, so Add opens the menu rather than the form.
  const existingPort = await ensureNvmeOfPortPresent(api, targetPort);

  await openNvmeOfSubsystemDetails(page, targetName);
  await openNewPortFormOnDetails(page);

  const { portForm } = nvmeOfLocators;
  await expect(page.locator(portForm.transportType)).toContainText('TCP');
  // Address is required and starts empty.
  await expect(page.locator(portForm.save)).toBeDisabled();

  // Waits for the card to list the new port: the save links it to the subsystem the menu was opened from.
  await saveNewTcpPortOnDetails(page, created);

  // Only the new one: the existing port in the menu was not picked.
  await expect(page.locator(nvmeOfLocators.details.removePort(targetPort))).toBeHidden();

  const port = await findNvmeOfPort(api, created);
  expect(port, `a TCP port on ${created.address}:${created.port}`).toMatchObject({ addr_trtype: 'TCP' });
  // Polled: the link is a second call, made after the create answered.
  await expect.poll(async () => (await findNvmeOfSubsystem(api, targetName))?.ports).toEqual([port?.id]);
  expect(await findNvmeOfPort(api, targetPort)).toMatchObject({ id: existingPort.id });
});

test('deleting a subsystem from the card removes it and its associations', async ({ page, api, pool }) => {
  const zvol = `${pool}/e2e-nvme-ns-target`;
  await requireRoomOnNvmeOfCard(api, 2);
  await provisionLinkedNvmeOfSubsystem(api, {
    name: targetName,
    zvol,
    port: targetPort,
    hostnqn: targetHost,
  });
  const bystanderBefore = await provisionLinkedNvmeOfSubsystem(api, {
    name: bystanderName,
    zvol: `${pool}/e2e-nvme-ns-bystander`,
    port: bystanderPort,
    hostnqn: bystanderHost,
  });

  await deleteNvmeOfSubsystemFromCard(page, targetName);

  // Polled rather than read once: the row can also be hidden while the card is
  // between loads, which proves nothing.
  await expect.poll(() => findNvmeOfSubsystem(api, targetName)).toBeUndefined();
  expect(await findNvmeOfNamespaces(api, zvolDevicePath(zvol))).toEqual([]);
  // The shared objects outlive the links; only the subsystem's own namespace goes.
  expect(await findNvmeOfPort(api, targetPort)).toBeDefined();
  expect(await findNvmeOfHost(api, targetHost)).toBeDefined();
  expect(await findDataset(api, zvol)).toBeDefined();

  // The whole point of the second subsystem: the card looks right either way.
  await expect(page.locator(nvmeOfLocators.card.row(bystanderName))).toBeVisible();
  expect(await requireNvmeOfSubsystem(api, bystanderName)).toMatchObject({
    id: bystanderBefore.id,
    ports: bystanderBefore.ports,
    hosts: bystanderBefore.hosts,
    namespaces: bystanderBefore.namespaces,
  });
});

test('the global configuration saves the base NQN and offers RDMA, ANA and SPDK only where usable', async ({
  page, api, entitlements,
}) => {
  const changedBaseNqn = originalBaseNqn === firstBaseNqn ? secondBaseNqn : firstBaseNqn;

  await openNvmeOfGlobalConfiguration(page);

  // No RDMA-capable NIC and no HA on the CI appliance.
  await expect(page.locator(nvmeOfLocators.globalConfig.rdma)).toBeDisabled();
  await expect(page.locator(nvmeOfLocators.globalConfig.ana)).toBeDisabled();
  const spdk = page.locator(nvmeOfLocators.globalConfig.spdk);
  if (isNotDenied(entitlements, entitlementFeature.nvmeOfSpdk)) {
    await expect(spdk).toBeVisible();
  } else {
    await expect(spdk).toBeHidden();
  }

  await saveNvmeOfBaseNqn(page, changedBaseNqn);

  expect(await readNvmeOfBaseNqn(api)).toBe(changedBaseNqn);
});
