import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnButtonHarness, TnIconHarness } from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { NvmeOfNamespaceType } from 'app/enums/nvme-of.enum';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import {
  AddSubsystemNamespaceComponent,
} from 'app/pages/sharing/nvme-of/add-subsystem/add-subsystem-namespaces/add-subsystem-namespace/add-subsystem-namespace.component';
import {
  AddSubsystemNamespacesComponent,
} from 'app/pages/sharing/nvme-of/add-subsystem/add-subsystem-namespaces/add-subsystem-namespaces.component';
import { NamespaceChanges } from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/namespace-changes.interface';
import {
  NamespaceDescriptionComponent,
} from 'app/pages/sharing/nvme-of/namespaces/namespace-description/namespace-description.component';

describe('AddSubsystemNamespacesComponent', () => {
  let spectator: Spectator<AddSubsystemNamespacesComponent>;
  let loader: HarnessLoader;
  let namespacesField: FieldTree<NamespaceChanges[]>;

  const newNamespace = {
    device_path: '/mnt/tank/file1',
    device_type: NvmeOfNamespaceType.File,
    filesize: 1024,
  };

  const createComponent = createComponentFactory({
    component: AddSubsystemNamespacesComponent,
    imports: [
      MockComponent(NamespaceDescriptionComponent),
    ],
    providers: [
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.success(newNamespace)),
      }),
    ],
  });

  beforeEach(() => {
    const model = signal({ namespaces: [] as NamespaceChanges[] });
    namespacesField = runInInjectionContext(TestBed.inject(Injector), () => form(model)).namespaces;

    spectator = createComponent({
      props: {
        namespacesField,
      },
    });

    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows a hint when no namespaces have been added yet', () => {
    expect(spectator.query('.empty-state')).toHaveText('Select files or zvols to expose.');
    expect(spectator.query('.namespaces-list')).not.toExist();
  });

  it('shows namespace list when namespaces are present', () => {
    const namespaces: NamespaceChanges[] = [
      {
        device_path: '/mnt/tank/file1',
        device_type: NvmeOfNamespaceType.File,
        filesize: 1024,
      },
    ];

    namespacesField().value.set(namespaces);
    spectator.detectChanges();

    expect(spectator.query('.empty-state')).not.toExist();
    expect(spectator.query('.namespaces-list')).toExist();
    expect(spectator.query('ix-namespace-description')).toExist();
  });

  it('opens AddSubsystemNamespaceComponent and adds new namespace to the list when it closes', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();
    spectator.detectChanges();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
      AddSubsystemNamespaceComponent,
      { title: 'Add Namespace' },
    );

    expect(namespacesField().value()).toEqual([newNamespace]);
    expect(namespacesField().dirty()).toBe(true);
    expect(spectator.query('.empty-state')).not.toExist();
    expect(spectator.query('.namespaces-list')).toExist();
  });

  it('removes a namespace from the list when clear icon is pressed', async () => {
    const namespaces: NamespaceChanges[] = [
      {
        device_path: '/mnt/tank/file1',
        device_type: NvmeOfNamespaceType.File,
        filesize: 1024,
      },
      {
        device_path: '/mnt/tank/file2',
        device_type: NvmeOfNamespaceType.File,
        filesize: 2048,
      },
    ];

    namespacesField().value.set(namespaces);
    spectator.detectChanges();

    const deleteButtons = await loader.getAllHarnesses(TnIconHarness.with({ name: 'close' }));
    expect(deleteButtons).toHaveLength(2);

    await deleteButtons[0].click();

    expect(namespacesField().value()).toEqual([namespaces[1]]);
  });

  it('prevents duplicate namespaces from being added', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();
    spectator.detectChanges();

    // Try to add the same namespace again
    await addButton.click();
    spectator.detectChanges();

    expect(namespacesField().value()).toEqual([newNamespace]);
  });
});
