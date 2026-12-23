import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TreeModule } from '@bugsplat/angular-tree-component';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnCheckboxHarness, TnFilePickerHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { InitShutdownScriptType } from 'app/enums/init-shutdown-script-type.enum';
import { InitShutdownScriptWhen } from 'app/enums/init-shutdown-script-when.enum';
import { InitShutdownScript } from 'app/interfaces/init-shutdown-script.interface';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { InitShutdownFormComponent } from 'app/pages/system/advanced/init-shutdown/init-shutdown-form/init-shutdown-form.component';
import { FilesystemService } from 'app/services/filesystem.service';
import { SystemGeneralService } from 'app/services/system-general.service';

describe('InitShutdownFormComponent', () => {
  let spectator: Spectator<InitShutdownFormComponent>;
  let loader: HarnessLoader;
  let api: MockApiService;

  const createComponent = createComponentFactory({
    component: InitShutdownFormComponent,
    imports: [TreeModule],
    providers: [
      ...ixFormTestingProviders(),
      mockApi([
        mockCall('initshutdownscript.create', null),
        mockCall('initshutdownscript.update', null),
      ]),
      mockProvider(SystemGeneralService),
      mockProvider(FilesystemService, {
        getFilesystemNodeProvider: jest.fn(() => {
          return () => {
            return of([]);
          };
        }),
      }),
      mockAuth(),
    ],
  });

  async function getField(label: string): Promise<TnFormControlHarness> {
    return loader.getHarness(TnFormControlHarness.with({ label }));
  }

  async function getEnabled(): Promise<TnCheckboxHarness> {
    return loader.getHarness(TnCheckboxHarness.with({ label: 'Enabled' }));
  }

  describe('adding new init/shutdown script', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(MockApiService);
    });

    it('saves values for new script when form is being submitted', async () => {
      await (await getField('Description')).setValue('Clear space');
      await (await getField('Type')).setValue('Command');
      await (await getField('Command')).setValue('rf -rf /');
      await (await getField('When')).setValue('Pre Init');
      await (await getField('Timeout')).setValue('60');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(api.call).toHaveBeenCalledWith('initshutdownscript.create', [{
        command: 'rf -rf /',
        comment: 'Clear space',
        enabled: true,
        timeout: 60,
        type: InitShutdownScriptType.Command,
        when: InitShutdownScriptWhen.PreInit,
      }]);
    });

    it('shows and saves script file when type is Script', async () => {
      await (await getField('Description')).setValue('New 2');
      await (await getField('Type')).setValue('Script');
      await (await getField('When')).setValue('Shutdown');

      const explorer = await loader.getHarness(TnFilePickerHarness);
      await explorer.setValue('/mnt/new.sh');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(api.call).toHaveBeenCalledWith('initshutdownscript.create', [{
        comment: 'New 2',
        enabled: true,
        script: '/mnt/new.sh',
        timeout: 10,
        type: InitShutdownScriptType.Script,
        when: InitShutdownScriptWhen.Shutdown,
      }]);
    });
  });

  describe('editing existing init/shutdown script', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: {
          editScript: {
            id: 13,
            comment: 'Existing script',
            enabled: true,
            type: InitShutdownScriptType.Script,
            script: '/mnt/existing.sh',
            when: InitShutdownScriptWhen.PostInit,
            timeout: 45,
          } as InitShutdownScript,
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(MockApiService);
    });

    it('shows current values when form is being edited', async () => {
      expect(await (await getField('Description')).getValue()).toBe('Existing script');
      expect(await (await getField('Type')).getValue()).toBe('Script');
      expect(await (await getField('When')).getValue()).toBe('Post Init');
      expect(await (await getEnabled()).isChecked()).toBe(true);
      expect(await (await getField('Timeout')).getValue()).toBe('45');

      const explorer = await loader.getHarness(TnFilePickerHarness);
      expect(await explorer.getValue()).toBe('/mnt/existing.sh');
    });

    it('blocks Save while the shown Command is empty, whatever the hidden Script holds', async () => {
      await (await getField('Type')).setValue('Command');

      expect(spectator.component.canSubmit()).toBe(false);

      await (await getField('Command')).setValue('ls');
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('sends an update payload to websocket and closes modal when save is pressed', async () => {
      await (await getEnabled()).uncheck();
      await (await getField('Type')).setValue('Command');
      await (await getField('Command')).setValue('ls -la');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(api.call).toHaveBeenCalledWith('initshutdownscript.update', [
        13,
        {
          comment: 'Existing script',
          enabled: false,
          command: 'ls -la',
          timeout: 45,
          type: InitShutdownScriptType.Command,
          when: InitShutdownScriptWhen.PostInit,
        },
      ]);
    });
  });
});
