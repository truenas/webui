import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { FieldTree } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnButtonHarness, TnInputHarness } from '@truenas/ui-components';
import { MockComponents } from 'ng-mocks';
import { of } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { NvmeOfNamespaceType } from 'app/enums/nvme-of.enum';
import { NvmeOfHost, NvmeOfPort, NvmeOfSubsystem } from 'app/interfaces/nvme-of.interface';
import { DetailsTableHarness } from 'app/modules/details-table/details-table.harness';
import { EditableHarness } from 'app/modules/forms/editable/editable.harness';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  AddSubsystemHostsComponent,
} from 'app/pages/sharing/nvme-of/add-subsystem/add-subsystem-hosts/add-subsystem-hosts.component';
import {
  AddSubsystemNamespacesComponent,
} from 'app/pages/sharing/nvme-of/add-subsystem/add-subsystem-namespaces/add-subsystem-namespaces.component';
import {
  AddSubsystemPortsComponent,
} from 'app/pages/sharing/nvme-of/add-subsystem/add-subsystem-ports/add-subsystem-ports.component';
import { AddSubsystemComponent } from 'app/pages/sharing/nvme-of/add-subsystem/add-subsystem.component';
import { NamespaceChanges } from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/namespace-changes.interface';
import { NvmeOfService } from 'app/pages/sharing/nvme-of/services/nvme-of.service';

describe('AddSubsystemComponent', () => {
  let spectator: Spectator<AddSubsystemComponent>;
  let loader: HarnessLoader;
  const newSubsystem = { id: 7 } as NvmeOfSubsystem;
  const createComponent = createComponentFactory({
    component: AddSubsystemComponent,
    imports: [
      MockComponents(
        AddSubsystemHostsComponent,
        AddSubsystemNamespacesComponent,
        AddSubsystemPortsComponent,
      ),
    ],
    providers: [
      mockProvider(NvmeOfService, {
        associatePorts: jest.fn(() => of(undefined)),
        associateHosts: jest.fn(() => of(undefined)),
      }),
      mockAuth(),
      mockApi([
        mockCall('nvmet.subsys.create', newSubsystem),
        mockCall('nvmet.namespace.create', null),
      ]),
    ],
  });

  // The child lists are mocked, so their field inputs are read straight off the mock and written the way the
  // real children write them.
  function setListField<T>(field: unknown, value: T[]): void {
    (field as FieldTree<T[]>)().value.set(value);
    spectator.detectChanges();
  }

  function asJson(value: unknown): unknown {
    return JSON.parse(JSON.stringify(value));
  }

  async function setName(name: string): Promise<void> {
    const nameField = await loader.getHarness(TnFormControlHarness.with({ label: 'Subsystem Name' }));
    await nameField.setValue(name);
  }

  async function goToAccessStep(): Promise<void> {
    const nextButton = await loader.getHarness(TnButtonHarness.with({ label: 'Next' }));
    await nextButton.click();
  }

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('creates a subsystem with ports, hosts, and namespaces', async () => {
    const closedSpy = jest.fn();
    spectator.component.closed.subscribe(closedSpy);

    // tn-stepper renders only the active step's content, so harnesses resolve
    // straight from the document-root loader.
    await setName('subsystem1');

    const details = await loader.getHarness(DetailsTableHarness);
    const nqnEditable = await details.getHarnessForItem('NQN', EditableHarness);
    await nqnEditable.open();
    const nqnInput = await loader.getHarness(TnInputHarness.with({ selector: '.nqn-input' }));
    await nqnInput.setValue('my-nqn');
    await nqnEditable.tryToClose();

    const namespaces = [
      {
        device_path: '/dev/zvol/pool/zvol1',
        device_type: NvmeOfNamespaceType.Zvol,
      },
      {
        device_path: '/mnt/pool/file.img',
        device_type: NvmeOfNamespaceType.File,
      },
    ] as NamespaceChanges[];
    setListField(spectator.query(AddSubsystemNamespacesComponent).namespacesField, namespaces);

    await goToAccessStep();

    setListField(spectator.query(AddSubsystemPortsComponent).portsField, [{ id: 100 } as NvmeOfPort]);

    const allowAnyHost = await loader.getHarness(TnFormControlHarness.with({ label: 'Allow any host to connect' }));
    await allowAnyHost.setValue(false);

    setListField(spectator.query(AddSubsystemHostsComponent).hostsField, [{ id: 200 } as NvmeOfHost]);

    const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    await saveButton.click();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('nvmet.subsys.create', [
      {
        name: 'subsystem1',
        subnqn: 'my-nqn',
        allow_any_host: false,
      },
    ]);
    // Compared as JSON: the form tags each row with an enumerable symbol that never goes over the wire.
    const nvmeOfService = spectator.inject(NvmeOfService);
    expect(nvmeOfService.associatePorts).toHaveBeenCalledWith(newSubsystem, expect.anything());
    expect(asJson(jest.mocked(nvmeOfService.associatePorts).mock.calls[0][1])).toEqual([{ id: 100 }]);
    expect(nvmeOfService.associateHosts).toHaveBeenCalledWith(newSubsystem, expect.anything());
    expect(asJson(jest.mocked(nvmeOfService.associateHosts).mock.calls[0][1])).toEqual([{ id: 200 }]);

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('nvmet.namespace.create', [{
      subsys_id: 7,
      device_type: NvmeOfNamespaceType.Zvol,
      device_path: '/dev/zvol/pool/zvol1',
    }]);

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('nvmet.namespace.create', [{
      subsys_id: 7,
      device_type: NvmeOfNamespaceType.File,
      device_path: '/mnt/pool/file.img',
    }]);

    expect(closedSpy).toHaveBeenCalledWith(newSubsystem);
  });

  it('keeps Next disabled until a name is entered', async () => {
    const nextButton = await loader.getHarness(TnButtonHarness.with({ label: 'Next' }));
    expect(await nextButton.isDisabled()).toBe(true);

    await setName('subsystem1');

    expect(await nextButton.isDisabled()).toBe(false);
  });

  it('lets any host connect by default, without the hosts list', async () => {
    await setName('subsystem1');
    await goToAccessStep();

    expect(spectator.query(AddSubsystemHostsComponent)).not.toExist();

    const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    await saveButton.click();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('nvmet.subsys.create', [
      {
        name: 'subsystem1',
        subnqn: null,
        allow_any_host: true,
      },
    ]);
    expect(spectator.inject(NvmeOfService).associateHosts).not.toHaveBeenCalled();
    expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('nvmet.namespace.create', expect.anything());
  });

  it('reports unsaved changes once the user edits the form', async () => {
    expect(spectator.component.hasUnsavedChanges()).toBe(false);

    await setName('subsystem1');

    expect(spectator.component.hasUnsavedChanges()).toBe(true);
  });
});
