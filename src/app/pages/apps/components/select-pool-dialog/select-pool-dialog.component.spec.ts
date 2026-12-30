import { DialogRef } from '@angular/cdk/dialog';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnButtonHarness, TnCheckboxHarness, TnSelectHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { helptextApps } from 'app/helptext/apps/apps';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { SelectPoolDialog } from 'app/pages/apps/components/select-pool-dialog/select-pool-dialog.component';
import { ApplicationsService } from 'app/pages/apps/services/applications.service';
import { DockerStore } from 'app/pages/apps/store/docker.store';

describe('SelectPoolDialogComponent', () => {
  let spectator: Spectator<SelectPoolDialog>;
  let loader: HarnessLoader;

  const createComponent = createComponentFactory({
    component: SelectPoolDialog,
    imports: [ReactiveFormsModule],
    providers: [
      mockAuth(),
      mockProvider(DockerStore, {
        setDockerPool: jest.fn(() => of({ pool: 'pool' })),
        selectedPool: signal(null),
      }),
      mockProvider(ApplicationsService, {
        getPoolList: jest.fn(() => of([{ name: 'pool1' }, { name: 'pool2' }])),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
        jobDialog: jest.fn(() => ({ afterClosed: () => of(null) })),
      }),
      mockProvider(DialogRef),
      mockProvider(Router),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('loads pools available in system and shows them in the dropdown', async () => {
    const poolSelect = await loader.getHarness(TnSelectHarness);
    expect(await poolSelect.getOptions()).toEqual(['pool1', 'pool2']);
  });

  it('disables Choose until a pool is selected', async () => {
    const chooseButton = await loader.getHarness(TnButtonHarness.with({ label: 'Choose' }));
    expect(await chooseButton.isDisabled()).toBe(true);

    const poolSelect = await loader.getHarness(TnSelectHarness);
    await poolSelect.selectOption('pool2');

    expect(await chooseButton.isDisabled()).toBe(false);
  });

  it('sets a pool for applications when form is submitted', async () => {
    const poolSelect = await loader.getHarness(TnSelectHarness);
    await poolSelect.selectOption('pool2');

    const chooseButton = await loader.getHarness(TnButtonHarness.with({ label: 'Choose' }));
    await chooseButton.click();

    expect(spectator.inject(DockerStore).setDockerPool).toHaveBeenCalledWith('pool2', false);
    expect(spectator.inject(DialogRef).close).toHaveBeenCalledWith(true);
  });

  it('shows a warning when no pools are available and takes user to create one', () => {
    const appService = spectator.inject(ApplicationsService);
    jest.spyOn(appService, 'getPoolList').mockReturnValue(of([] as WebUiQueryEntity<'pool.query'>[]));
    spectator.component.ngOnInit();

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      title: helptextApps.noPool.title,
      message: helptextApps.noPool.message,
      hideCheckbox: true,
      buttonText: helptextApps.noPool.action,
    });
    expect(spectator.inject(Router).navigate).toHaveBeenCalledWith(['/storage', 'create']);
  });
});

describe('SelectPoolDialogComponent Migrate Checkbox', () => {
  const createMigrateTestComponent = createComponentFactory({
    component: SelectPoolDialog,
    imports: [ReactiveFormsModule],
    providers: [
      mockAuth(),
      mockProvider(ApplicationsService, {
        getPoolList: jest.fn(() => of([{ name: 'pool1' }, { name: 'pool2' }])),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
        jobDialog: jest.fn(() => ({ afterClosed: () => of(null) })),
      }),
      mockProvider(DialogRef),
      mockProvider(Router),
    ],
  });

  it('shows migrateApplications checkbox only when user changes selected pool', async () => {
    const setDockerPoolMock = jest.fn(() => of(true));
    const spectator = createMigrateTestComponent({
      providers: [
        mockProvider(DockerStore, {
          selectedPool: signal('pool1'),
          setDockerPool: setDockerPoolMock,
        }),
      ],
    });

    const loader = TestbedHarnessEnvironment.loader(spectator.fixture);

    let checkbox = await loader.getAllHarnesses(TnCheckboxHarness.with({ label: /Migrate existing/ }));
    expect(checkbox).toHaveLength(0);

    const poolSelect = await loader.getHarness(TnSelectHarness);
    await poolSelect.selectOption('pool2');
    spectator.detectChanges();

    checkbox = await loader.getAllHarnesses(TnCheckboxHarness.with({ label: /Migrate existing/ }));
    expect(checkbox).toHaveLength(1);
  });

  it('does not show migrateApplications checkbox when no pool is selected initially', async () => {
    const spectator = createMigrateTestComponent({
      providers: [
        mockProvider(DockerStore, {
          selectedPool: signal(null),
          setDockerPool: jest.fn(),
        }),
      ],
    });

    const loader = TestbedHarnessEnvironment.loader(spectator.fixture);

    const poolSelect = await loader.getHarness(TnSelectHarness);
    await poolSelect.selectOption('pool1');
    spectator.detectChanges();

    const checkbox = await loader.getAllHarnesses(TnCheckboxHarness.with({ label: /Migrate existing/ }));
    expect(checkbox).toHaveLength(0);
  });

  it('sends migrateApplications: true when checkbox is checked', async () => {
    const setDockerPoolMock = jest.fn(() => of(true));

    const spectator = createMigrateTestComponent({
      providers: [
        mockProvider(DockerStore, {
          selectedPool: signal('pool1'),
          setDockerPool: setDockerPoolMock,
        }),
      ],
    });

    const loader = TestbedHarnessEnvironment.loader(spectator.fixture);

    const poolSelect = await loader.getHarness(TnSelectHarness);
    await poolSelect.selectOption('pool2');
    spectator.detectChanges();

    const checkbox = await loader.getHarness(TnCheckboxHarness.with({ label: /Migrate existing/ }));
    await checkbox.check();

    const chooseButton = await loader.getHarness(TnButtonHarness.with({ label: 'Choose' }));
    await chooseButton.click();

    expect(setDockerPoolMock).toHaveBeenCalledWith('pool2', true);
  });
});
