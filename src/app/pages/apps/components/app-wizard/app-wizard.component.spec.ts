import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { ActivatedRoute, Router } from '@angular/router';
import { Spectator } from '@ngneat/spectator';
import { mockProvider, createComponentFactory } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import {
  TnAutocompleteHarness, TnButtonHarness, TnCheckboxHarness, TnDialog, TnFormFieldHarness, TnInputHarness,
  TnSelectHarness,
} from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { firstValueFrom, of, throwError } from 'rxjs';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockJob, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ApiErrorName } from 'app/enums/api.enum';
import { JobState } from 'app/enums/job-state.enum';
import { JobExceptionType } from 'app/enums/response-error-type.enum';
import { ApiErrorDetails } from 'app/interfaces/api-error.interface';
import { ChartFormValue, App, ChartSchemaNodeConf } from 'app/interfaces/app.interface';
import { CatalogApp, CatalogAppVersion } from 'app/interfaces/catalog.interface';
import { Job } from 'app/interfaces/job.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { UnsavedChangesService } from 'app/modules/unsaved-changes/unsaved-changes.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory, WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { AppWizardComponent } from 'app/pages/apps/components/app-wizard/app-wizard.component';
import { DockerHubRateInfoDialog } from 'app/pages/apps/components/dockerhub-rate-limit-info-dialog/dockerhub-rate-limit-info-dialog.component';
import { ApplicationsService } from 'app/pages/apps/services/applications.service';
import { DockerStore } from 'app/pages/apps/store/docker.store';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FailedJobError } from 'app/services/errors/error.classes';
import { PathConsumer } from 'app/services/path-conflicts/path-conflicts.service';

const appVersion121 = {
  healthy: true,
  human_version: '0.9.1',
  metadata: {
    app_version: '0.9.1',
  },
  schema: {
    groups: [
      { name: 'Networking' },
      { name: 'Port Forwarding' },
      { name: 'Health Check' },
      { name: 'Workload Details' },
      { name: 'Scaling/Update Policy' },
      { name: 'Restart Policy' },
      { name: 'IPFS Configuration' },
    ],
    questions: [
      {
        group: 'Scaling/Update Policy',
        label: 'Update Strategy',
        schema: {
          default: 'RollingUpdate',
          enum: [
            {
              value: 'RollingUpdate',
              description: 'Create new containers and then kill old ones',
            },
            {
              value: 'Recreate',
              description: 'Kill existing containers before creating new ones',
            },
          ],
          show_if: [
            ['workloadType', '=', 'Deployment'],
          ],
          type: 'string',
        },
        variable: 'updateStrategy',
      },
      {
        description: 'Restart Policy for workload',
        group: 'Restart Policy',
        label: 'Restart Policy',
        schema: {
          default: 'OnFailure',
          enum: [],
          show_if: [
            ['workloadType', '!=', 'Deployment'],
          ],
          type: 'string',
        },
        variable: 'jobRestartPolicy',
      },
      {
        description: 'Please specify type of workload to deploy',
        group: 'Workload Details',
        label: 'Workload Type',
        schema: {
          default: 'Deployment',
          enum: [
            {
              description: 'Deploy a Deployment workload',
              value: 'Deployment',
            },
          ],
          hidden: true,
          required: true,
          type: 'string',
        } as ChartSchemaNodeConf,
        variable: 'workloadType',
      },
      {
        description: 'Add External Interfaces',
        group: 'Networking',
        label: 'Add external Interfaces',
        schema: {
          show_if: [
            ['updateStrategy', '!=', 'Recreate'],
          ],
          type: 'list',
          items: [
            {
              variable: 'interfaceConfiguration',
              label: 'Interface Configuration',
              schema: {
                $ref: ['normalize/interfaceConfiguration'],
                type: 'dict',
                attrs: [],
              },
            },
          ],
        },
        variable: 'externalInterfaces',
      },
      {
        group: 'Networking',
        label: 'Provide access to node network namespace for the workload',
        schema: {
          default: false,
          show_if: [
            ['externalInterfaces', '=', []],
          ],
          type: 'boolean',
        },
        variable: 'hostNetwork',
      },
      {
        description: 'Specify ports of node and workload to forward traffic from node port to workload port',
        group: 'Port Forwarding',
        label: 'Specify Node ports to forward to workload',
        schema: {
          items: [],
          show_if: [
            ['hostNetwork', '=', false],
          ],
          type: 'list',
        },
        variable: 'portForwardingList',
      },
      {
        description: 'Configure Liveness Probe',
        group: 'Health Check',
        label: 'Liveness Probe',
        schema: {
          attrs: [],
          default: false,
          hidden: true,
          type: 'boolean',
        },
        variable: 'livenessProbe',
      },
      {
        variable: 'service',
        description: 'IPFS Service Configuration',
        label: 'IPFS Service Configuration',
        group: 'IPFS Configuration',
        schema: {
          type: 'dict',
          required: true,
          attrs: [
            {
              variable: 'swarmPort',
              label: 'Swarm Port to use for IPFS (Public)',
              schema: {
                type: 'int',
                default: 9401,
                required: true,
              },
            },
            {
              variable: 'apiPort',
              label: 'API Port to use for IPFS (local)',
              schema: {
                type: 'int',
                default: 9501,
                required: true,
              },
            },
            {
              variable: 'gatewayPort',
              label: 'Gateway Port to use for IPFS (local)',
              schema: {
                type: 'int',
                default: 9880,
                required: true,
              },
            },
          ],
        },
      },
    ],
  },
} as CatalogAppVersion;

const appVersion120 = {
  healthy: true,
  human_version: '0.9.0',
  metadata: {
    app_version: '0.9.0',
  },
  schema: {
    groups: [
      {
        description: 'Configure networking for container',
        name: 'Networking',
      },
    ],
    questions: [
      {
        group: 'Networking',
        label: 'Provide access to node network namespace for the workload Another Version',
        schema: {
          default: true,
          type: 'boolean',
        },
        variable: 'hostNetworkDifferentVersion',
      },
      {
        group: 'Networking',
        label: 'Provide access hidden',
        schema: {
          default: true,
          type: 'boolean',
          hidden: true,
        },
        variable: 'hostNetworkDifferentVersionHidden',
      },
    ],
  },
} as CatalogAppVersion;

describe('AppWizardComponent', () => {
  let spectator: Spectator<AppWizardComponent>;
  let loader: HarnessLoader;
  const selectedPool = signal<string | null>('pool set');

  beforeEach(() => selectedPool.set('pool set'));

  const existingCatalogApp = {
    name: 'ipfs',
    versions: {
      ['1.2.1' as string]: appVersion121,
      ['1.2.0' as string]: appVersion120,
    },
    latest_version: '1.2.1',
  } as CatalogApp;

  const existingAppEdit = {
    name: 'app-name',
    id: 'app_name',
    config: {
      maizeEnabled: true,
      release_name: 'app_name',
      timezone: 'America/Los_Angeles',
    } as Record<string, ChartFormValue>,
    metadata: {},
    version_details: {
      schema: {
        groups: [
          { name: 'Machinaris Configuration' },
        ],
        questions: [
          {
            variable: 'timezone',
            group: 'Machinaris Configuration',
            schema: {
              type: 'string',
              enum: [{ value: 'America/Los_Angeles', description: "'America/Los_Angeles' timezone" }],
              default: 'America/Los_Angeles',
            },
          },
        ],
      },
    },
  } as App;

  const createComponent = createComponentFactory({
    component: AppWizardComponent,
    imports: [
      MockComponent(DockerHubRateInfoDialog),
      MockComponent(PageHeaderComponent),
    ],
    componentProviders: [
      mockProvider(TnDialog),
    ],
    providers: [
      ...ixFormTestingProviders(),
      provideTnFormFieldErrors(),
      mockProvider(DialogService, {
        jobDialog: jest.fn(() => ({
          afterClosed: () => of({}),
        })),
        warn: jest.fn(() => of(true)),
      }),
      mockProvider(UnsavedChangesService, {
        showConfirmDialog: jest.fn(() => of(true)),
      }),
      mockProvider(ApplicationsService, {
        getCatalogAppDetails: jest.fn(() => of(existingCatalogApp)),
        getApp: jest.fn(() => of([existingAppEdit])),
        getAllApps: jest.fn(() => of([existingAppEdit])),
      }),
      mockApi([
        mockCall('app.path_compatibility_checks', {}),
        mockJob('app.create', { state: JobState.Success }),
        mockJob('app.update', { state: JobState.Success }),
        mockCall(
          'catalog.get_app_details',
          existingCatalogApp as unknown as CallResponse<WebUiApiDirectory, 'catalog.get_app_details'>,
        ),
        mockQuery('app.query', [existingAppEdit as unknown as WebUiQueryEntity<'app.query'>]),
        mockCall('app.image.dockerhub_rate_limit', {
          total_pull_limit: 13,
          total_time_limit_in_secs: 21600,
          remaining_pull_limit: 3,
          remaining_time_limit_in_secs: 21600,
          error: null,
        }),
      ]),
      mockProvider(DockerStore, {
        selectedPool,
      }),
      mockProvider(Router),
      mockAuth(),
    ],
  });

  function setAnswer(name: string, answer: string): void {
    // eslint-disable-next-line @typescript-eslint/dot-notation
    const field = spectator.component['form'][name] as FieldTree<unknown>;
    field().value.set(answer);
    field().markAsDirty();
  }

  describe('Edit app', () => {
    beforeEach(() => {
      spectator = createComponent({
        providers: [
          {
            provide: ActivatedRoute,
            useValue: {
              parent: {
                params: of({ appId: 'app_name', catalog: 'TRUENAS', train: 'stable' }),
              },
              routeConfig: { path: 'edit' },
            },
          },
        ],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      spectator.inject(ApplicationsService);
    });

    it('navigates to app detail page if pool is not set', () => {
      const router = spectator.inject(Router);
      jest.spyOn(router, 'navigate').mockImplementation();

      selectedPool.set(null);
      spectator.component.ngOnInit();

      expect(router.navigate).toHaveBeenCalledWith(['/apps/available', 'stable', 'app_name']);
    });

    it('shows values for an existing data when form is opened for edit', async () => {
      const name = await loader.getHarness(TnInputHarness.with({ name: 'release_name' }));
      const timezone = await (await loader.getChildLoader('ix-form')).getHarness(TnAutocompleteHarness);

      expect(await name.getValue()).toBe('app_name');
      expect(await name.isDisabled()).toBe(true);
      expect(await timezone.getInputValue()).toBe("'America/Los_Angeles' timezone");
    });

    it('editing when form is submitted', async () => {
      setAnswer('timezone', 'Europe/Paris');

      const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Update' }));
      await saveButton.click();

      expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalled();
      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith(
        'app.update',
        ['app_name', {
          values: {
            timezone: 'Europe/Paris',
          },
        }, { force_path_conflicts: false }],
      );
    });

    it('shows the reason and stays on the form when the app library rejects the values', async () => {
      const dialog: DialogService = spectator.inject(DialogService);
      const error = new FailedJobError({
        method: 'app.update',
        exc_info: { type: JobExceptionType.CallError },
      } as Job);
      error.apiErrorDetails = {
        errname: ApiErrorName.Validation,
        reason: '[EINVAL] Invalid port [0]. Valid ports are between 1 and 65535',
      } as ApiErrorDetails;
      (dialog.jobDialog as jest.Mock).mockReturnValueOnce({ afterClosed: () => throwError(() => error) });
      setAnswer('timezone', 'Europe/Paris');

      const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Update' }));
      await saveButton.click();

      expect(dialog.warn).toHaveBeenCalledWith(
        'Cannot Update App',
        'Invalid port [0]. Valid ports are between 1 and 65535',
      );
      expect(spectator.inject(ErrorHandlerService).showErrorModal).not.toHaveBeenCalled();
      expect(spectator.inject(Router).navigate).not.toHaveBeenCalled();
    });

    it('shows the error modal for validation errors, which are EINVAL as well', async () => {
      const dialog: DialogService = spectator.inject(DialogService);
      const error = new FailedJobError({
        method: 'app.update',
        exc_info: { type: JobExceptionType.Validation },
      } as Job);
      error.apiErrorDetails = { errname: ApiErrorName.Validation, reason: '[EINVAL] values.port: Invalid' } as ApiErrorDetails;
      (dialog.jobDialog as jest.Mock).mockReturnValueOnce({ afterClosed: () => throwError(() => error) });

      const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Update' }));
      await saveButton.click();

      expect(dialog.warn).not.toHaveBeenCalled();
      expect(spectator.inject(ErrorHandlerService).showErrorModal).toHaveBeenCalledWith(error);
    });

    it('shows the error modal for an unexpected exception, which is reported as EINVAL as well', async () => {
      const dialog: DialogService = spectator.inject(DialogService);
      const error = new FailedJobError({
        method: 'app.update',
        exc_info: { type: 'KeyError' as JobExceptionType },
      } as Job);
      error.apiErrorDetails = { errname: ApiErrorName.Validation, reason: '\'values\'' } as ApiErrorDetails;
      (dialog.jobDialog as jest.Mock).mockReturnValueOnce({ afterClosed: () => throwError(() => error) });

      const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Update' }));
      await saveButton.click();

      expect(dialog.warn).not.toHaveBeenCalled();
      expect(spectator.inject(ErrorHandlerService).showErrorModal).toHaveBeenCalledWith(error);
    });
  });

  describe('Create app', () => {
    beforeEach(async () => {
      // The search box and the path conflict check wait on timers, which the tests advance explicitly.
      jest.useFakeTimers();
      spectator = createComponent({
        providers: [
          {
            provide: ActivatedRoute,
            useValue: {
              parent: {
                params: of({ appId: 'ipfs', catalog: 'TRUENAS', train: 'stable' }),
              },
              routeConfig: { path: 'install' },
            },
          },
        ],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      spectator.inject(ApplicationsService);
      await jest.runAllTimersAsync();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    /**
     * Install first asks the API for path conflicts. Its answer holds the app unstable until a timer releases
     * the pending task, so the click is only stable again once the fake clock moves on.
     */
    async function clickInstall(): Promise<void> {
      const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Install' }));
      let isDone = false;
      const click = saveButton.click().finally(() => {
        isDone = true;
      });
      while (!isDone) {
        await jest.advanceTimersByTimeAsync(10);
      }
      await click;
    }

    it('navigates to app detail page if pool is not set', () => {
      const router = spectator.inject(Router);
      jest.spyOn(router, 'navigate').mockImplementation();

      selectedPool.set(null);
      spectator.component.ngOnInit();

      expect(router.navigate).toHaveBeenCalledWith(['/apps/available', 'stable', 'ipfs']);
    });

    it('checks validation error when app name already in use', async () => {
      const applicationName = await loader.getHarness(TnInputHarness.with({ name: 'release_name' }));
      await applicationName.setValue('app-name');

      const applicationNameField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Application Name' }));
      expect(await applicationNameField.getErrorMessage()).toBe('The name "app-name" is already in use.');
    });

    it('requires an application name', async () => {
      setAnswer('release_name', '');

      const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Install' }));
      expect(await saveButton.isDisabled()).toBe(true);
    });

    it('shows values for app when form is opened for create', async () => {
      const releaseName = await loader.getHarness(TnInputHarness.with({ name: 'release_name' }));
      const version = await loader.getHarness(TnSelectHarness.with({ displayText: /Version:/ }));
      const apiPort = await loader.getHarness(TnInputHarness.with({ name: 'apiPort' }));
      const gatewayPort = await loader.getHarness(TnInputHarness.with({ name: 'gatewayPort' }));
      const swarmPort = await loader.getHarness(TnInputHarness.with({ name: 'swarmPort' }));
      const hostNetwork = await loader.getHarness(
        TnCheckboxHarness.with({ label: 'Provide access to node network namespace for the workload' }),
      );
      // Scoped to the form: the wizard's field-search box is a `tn-autocomplete` too, and it
      // comes first in the DOM.
      const updateStrategy = await (await loader.getChildLoader('ix-form')).getHarness(TnAutocompleteHarness);

      expect(await releaseName.getValue()).toBe('ipfs');
      expect(await version.getDisplayText()).toBe('Version: 0.9.1 / Revision: 1.2.1');
      expect(await apiPort.getValue()).toBe('9501');
      expect(await gatewayPort.getValue()).toBe('9880');
      expect(await swarmPort.getValue()).toBe('9401');
      expect(await hostNetwork.isChecked()).toBe(false);
      expect(await updateStrategy.getInputValue()).toBe('Create new containers and then kill old ones');
    });

    it('creating when form is submitted', async () => {
      const releaseName = await loader.getHarness(TnInputHarness.with({ name: 'release_name' }));
      const apiPort = await loader.getHarness(TnInputHarness.with({ name: 'apiPort' }));
      const gatewayPort = await loader.getHarness(TnInputHarness.with({ name: 'gatewayPort' }));
      const hostNetwork = await loader.getHarness(
        TnCheckboxHarness.with({ label: 'Provide access to node network namespace for the workload' }),
      );
      // Scoped to the form: the wizard's field-search box is a `tn-autocomplete` too, and it
      // comes first in the DOM.
      const updateStrategy = await (await loader.getChildLoader('ix-form')).getHarness(TnAutocompleteHarness);

      await releaseName.setValue('appname');
      await apiPort.setValue('9599');
      await gatewayPort.setValue('9822');
      await hostNetwork.check();
      // The input holds the current value, which filters the panel; clear it via a search
      // term before selecting a different option.
      await updateStrategy.setInputValue('Kill');
      await updateStrategy.selectOption('Kill existing containers before creating new ones');

      const version = await loader.getHarness(TnSelectHarness.with({ displayText: /Version:/ }));
      const swarmPort = await loader.getHarness(TnInputHarness.with({ name: 'swarmPort' }));

      expect(await releaseName.getValue()).toBe('appname');
      expect(await version.getDisplayText()).toBe('Version: 0.9.1 / Revision: 1.2.1');
      expect(await apiPort.getValue()).toBe('9599');
      expect(await gatewayPort.getValue()).toBe('9822');
      expect(await swarmPort.getValue()).toBe('9401');
      expect(await updateStrategy.getInputValue()).toBe('Kill existing containers before creating new ones');

      await jest.runAllTimersAsync();
      await clickInstall();

      expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalled();
      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith(
        'app.create',
        [{
          app_name: 'appname',
          catalog_app: 'ipfs',
          train: 'stable',
          values: {
            livenessProbe: false,
            release_name: 'appname',
            service: {
              apiPort: 9599,
              gatewayPort: 9822,
              swarmPort: 9401,
            },
            updateStrategy: 'Recreate',
            workloadType: 'Deployment',
          },
          version: '1.2.1',
        }, { force_path_conflicts: false }],
      );
    });

    it('updates form when app version is changed and schema is updated', async () => {
      const version = await loader.getHarness(TnSelectHarness.with({ displayText: /Version:/ }));
      await version.selectOption('Version: 0.9.0 / Revision: 1.2.0');

      const releaseName = await loader.getHarness(TnInputHarness.with({ name: 'release_name' }));
      const hostNetwork = await loader.getHarness(
        TnCheckboxHarness.with({ label: 'Provide access to node network namespace for the workload Another Version' }),
      );

      expect(await releaseName.getValue()).toBe('ipfs');
      expect(await version.getDisplayText()).toBe('Version: 0.9.0 / Revision: 1.2.0');
      expect(await hostNetwork.isChecked()).toBe(true);
    });

    it('submits form with hidden: true values as well since they should be a part of a request', async () => {
      const version = await loader.getHarness(TnSelectHarness.with({ displayText: /Version:/ }));
      await version.selectOption('Version: 0.9.0 / Revision: 1.2.0');

      await clickInstall();

      expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalled();
      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith(
        'app.create',
        [{
          app_name: 'ipfs',
          catalog_app: 'ipfs',
          train: 'stable',
          values: {
            hostNetworkDifferentVersion: true,
            hostNetworkDifferentVersionHidden: true,
            release_name: 'ipfs',
          },
          version: '1.2.0',
        }, { force_path_conflicts: false }],
      );
    });

    it('installs with force_path_conflicts once the user accepts a host path conflict', async () => {
      spectator.inject(MockApiService).mockCall('app.path_compatibility_checks', {
        '/mnt/pool/ds': [{
          service: 'sharing.smb', id: 1, name: 'smb1', path: '/mnt/pool/ds',
        } as PathConsumer],
      });
      const dialog = spectator.inject(DialogService);
      jest.mocked(dialog.confirm).mockReturnValueOnce(of(true));

      await clickInstall();

      expect(dialog.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Path Used Elsewhere' }));
      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith(
        'app.create',
        [expect.objectContaining({ app_name: 'ipfs' }), { force_path_conflicts: true }],
      );
    });

    it('shows Docker Hub Rate Limit Info Dialog when remaining_pull_limit is less then 5', () => {
      expect(spectator.inject(TnDialog, true).open).toHaveBeenCalledWith(DockerHubRateInfoDialog, {
        data: {
          total_pull_limit: 13,
          total_time_limit_in_secs: 21600,
          remaining_pull_limit: 3,
          remaining_time_limit_in_secs: 21600,
          error: null,
        },
      });
    });
  });

  describe('canDeactivate', () => {
    it('returns true if form is unchanged', async () => {
      const unsavedChangesService = spectator.inject(UnsavedChangesService);

      const result = await firstValueFrom(spectator.component.canDeactivate());
      expect(result).toBe(true);

      expect(unsavedChangesService.showConfirmDialog).not.toHaveBeenCalled();
    });

    it('calls showConfirmDialog if form is changed', async () => {
      const unsavedChangesService = spectator.inject(UnsavedChangesService);
      jest.spyOn(unsavedChangesService, 'showConfirmDialog').mockReturnValue(of(false));

      setAnswer('release_name', 'another');

      const result = await firstValueFrom(spectator.component.canDeactivate());
      expect(result).toBe(false);

      expect(unsavedChangesService.showConfirmDialog).toHaveBeenCalled();
    });
  });
});
