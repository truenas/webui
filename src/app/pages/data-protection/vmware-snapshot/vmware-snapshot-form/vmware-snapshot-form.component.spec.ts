import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnButtonHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { DatasetType } from 'app/enums/dataset.enum';
import { MatchDatastoresWithDatasets, VmwareSnapshot } from 'app/interfaces/vmware.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { VmwareSnapshotFormComponent } from './vmware-snapshot-form.component';

describe('VmwareSnapshotFormComponent', () => {
  const existingSnapshot = {
    id: 1,
    datastore: 'ds01',
    filesystem: 'fs01',
    hostname: '192.168.30.4',
    password: 'pleasechange',
    username: 'root',
  } as VmwareSnapshot;

  let spectator: Spectator<VmwareSnapshotFormComponent>;
  let closedSpy: jest.SpyInstance;
  let loader: HarnessLoader;

  const createComponent = createComponentFactory({
    component: VmwareSnapshotFormComponent,
    providers: [
      mockAuth(),
      mockApi([
        mockCall('vmware.match_datastores_with_datasets', {
          filesystems: [
            {
              type: DatasetType.Filesystem,
              name: 'fs01',
              description: 'filesystem 01',
            },
            {
              type: DatasetType.Filesystem,
              name: 'fs02',
              description: 'filesystem 02',
            },
          ],
          datastores: [
            {
              name: 'ds01',
              description: 'datastore 01',
              filesystems: ['fs01', 'fs02'],
            },
            {
              name: 'ds02',
              description: 'datastore 02',
              filesystems: ['fs02', 'fs01'],
            },
          ],
        } as MatchDatastoresWithDatasets),
        mockCall('vmware.create', null),
        mockCall('vmware.update', null),
      ]),
      ...ixFormTestingProviders(),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
    ],
  });

  const labels: Record<string, string> = {
    hostname: 'Hostname',
    username: 'Username',
    password: 'Password',
    filesystem: 'ZFS Filesystem',
    datastore: 'Datastore',
  };
  const getControl = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: labels[name] }),
  );

  describe('creates a new vm snapshot', () => {
    beforeEach(() => {
      spectator = createComponent();
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('creates a new vm snapshot task when new form is saved', async () => {
      await (await getControl('hostname')).setValue('192.168.30.4');
      await (await getControl('username')).setValue('root');
      await (await getControl('password')).setValue('pleasechange');

      const fetchDatastoresButton = await loader.getHarness(TnButtonHarness.with({ label: 'Fetch DataStores' }));
      await fetchDatastoresButton.click();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('vmware.match_datastores_with_datasets', [{
        hostname: '192.168.30.4',
        username: 'root',
        password: 'pleasechange',
      }]);

      await (await getControl('datastore')).setValue('ds01');
      expect(await (await getControl('filesystem')).getValue()).toBe('fs01');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('vmware.create', [{
        hostname: '192.168.30.4',
        username: 'root',
        password: 'pleasechange',
        filesystem: 'fs01',
        datastore: 'ds01',
      }]);
      expect(closedSpy).toHaveBeenCalledWith(true);
    });
  });

  describe('edits vm snapshot', () => {
    beforeEach(() => {
      spectator = createComponent({ props: { snapshotToEdit: { ...existingSnapshot } } });
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows values for an existing vm snapshot task when it is open for edit', async () => {
      expect(await (await getControl('hostname')).getValue()).toBe('192.168.30.4');
      expect(await (await getControl('username')).getValue()).toBe('root');
      expect(await (await getControl('password')).getValue()).toBe('pleasechange');
      expect(await (await getControl('filesystem')).getValue()).toBe('fs01');
      expect(await (await getControl('datastore')).getValue()).toBe('ds01');
    });

    it('saves updated vm snapshot task when form opened for edit is saved', async () => {
      await (await getControl('datastore')).setValue('ds01');
      await (await getControl('filesystem')).setValue('fs02');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'The filesystem fs02 is filesystem 02, but datastore ds01 is datastore 01. Is this correct?',
        }),
      );

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('vmware.update', [
        1,
        {
          hostname: '192.168.30.4',
          username: 'root',
          password: 'pleasechange',
          filesystem: 'fs02',
          datastore: 'ds01',
        },
      ]);
      expect(closedSpy).toHaveBeenCalledWith(true);
    });
  });

  describe('edits a snapshot saved with a filesystem other than its datastore\'s first', () => {
    beforeEach(() => {
      spectator = createComponent({ props: { snapshotToEdit: { ...existingSnapshot, filesystem: 'fs02' } } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('keeps the saved filesystem, and picks the first one of a datastore the user picks', async () => {
      expect(await (await getControl('filesystem')).getValue()).toBe('fs02');

      await (await getControl('datastore')).setValue('ds02');
      expect(await (await getControl('filesystem')).getValue()).toBe('fs02');
      await (await getControl('datastore')).setValue('ds01');
      expect(await (await getControl('filesystem')).getValue()).toBe('fs01');
    });
  });

  describe('host-driven submit', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: {
          snapshotToEdit: { ...existingSnapshot },
        },
      });
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('emits closed and updates when saved via the host submit() entry point', async () => {
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');

      // Select matching datastore/filesystem so no mismatch confirm is needed.
      await (await getControl('datastore')).setValue('ds01');
      await (await getControl('filesystem')).setValue('fs01');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('vmware.update', [1, expect.anything()]);
      expect(closedSpy).toHaveBeenCalledWith(true);
    });
  });
});
