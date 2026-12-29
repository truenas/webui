import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnButtonHarness, TnCheckboxHarness } from '@truenas/ui-components';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ScrubTask } from 'app/interfaces/pool-scrub.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { LocaleService } from 'app/modules/language/locale.service';
import { SchedulerHarness } from 'app/modules/scheduler/components/scheduler/scheduler.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  ScrubFormComponent, ScrubFormParams,
} from 'app/pages/storage/components/dashboard-pool/disk-health-card/scrub-form/scrub-form.component';
import { selectTimezone } from 'app/store/system-config/system-config.selectors';

describe('ScrubTaskFormComponent', () => {
  const existingScrubTask = {
    id: 13,
    description: 'Existing task',
    enabled: true,
    pool: 2,
    threshold: 40,
    schedule: {
      minute: '10',
      hour: '15',
      dom: '1,2',
      dow: '7',
      month: '*',
    },
  } as ScrubTask;

  let spectator: Spectator<ScrubFormComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: ScrubFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockProvider(LocaleService, {
        timezone: 'America/New_York',
        getShortTimeFormat: () => 'HH:mm',
      }),
      mockAuth(),
      mockProvider(DialogService),
      mockApi([
        mockCall('pool.scrub.create', null),
        mockCall('pool.scrub.update', null),
      ]),
      provideMockStore({
        selectors: [
          {
            selector: selectTimezone,
            value: 'America/New_York',
          },
        ],
      }),
    ],
  });

  function getThreshold(): Promise<TnFormControlHarness> {
    return loader.getHarness(TnFormControlHarness.with({ label: 'Threshold Days' }));
  }

  function getEnabledCheckbox(): Promise<TnCheckboxHarness> {
    return loader.getHarness(TnCheckboxHarness.with({ label: 'Enabled' }));
  }

  // The only production opener is storage-health-card's `formPanel.open(ScrubFormComponent, { inputs:
  // { scrubParams } })`, so every test drives the panel host: data in through the input, submission
  // through the base's `submit()`, and the result out through the `closed` output.
  function setupWith(scrubParams: ScrubFormParams): void {
    spectator = createComponent({ props: { scrubParams } });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  }

  describe('adds new task when form is opened without an existing task', () => {
    beforeEach(() => setupWith({ poolId: 2, existingScrubTask: null }));

    it('adds new scrub task', async () => {
      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      await (await loader.getHarness(SchedulerHarness)).setValue('* * 1,2 * *');
      await (await getThreshold()).setValue('30');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.scrub.create', [{
        pool: 2,
        enabled: true,
        schedule: {
          dom: '1,2',
          dow: '*',
          hour: '*',
          minute: '*',
          month: '*',
        },
        threshold: 30,
      }]);
      expect(closed).toHaveBeenCalledWith(true);
    });
  });

  it('blocks Save until the threshold and schedule are valid', async () => {
    setupWith({ poolId: 2, existingScrubTask: null });
    expect(spectator.component.canSubmit()).toBe(false);

    await (await loader.getHarness(SchedulerHarness)).setValue('0 * * * *');
    expect(spectator.component.canSubmit()).toBe(true);

    await (await getThreshold()).setValue('-1');
    expect(spectator.component.canSubmit()).toBe(false);

    await (await getThreshold()).setValue('');
    expect(spectator.component.canSubmit()).toBe(false);
  });

  describe('edits existing scrub task', () => {
    beforeEach(() => setupWith({ poolId: 2, existingScrubTask }));

    it('shows current values', async () => {
      expect(await (await getEnabledCheckbox()).isChecked()).toBe(true);
      expect(await (await loader.getHarness(SchedulerHarness)).getValue())
        .toBe('Custom At 15:10, on day 1 and 2 of the month, and on Sunday');
      expect(await (await getThreshold()).getValue()).toBe('40');
    });

    it('edits existing Scrub test task when form is opened for edit', async () => {
      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      await (await getEnabledCheckbox()).uncheck();
      await (await loader.getHarness(SchedulerHarness)).setValue('0 * * * *');
      await (await getThreshold()).setValue('20');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.scrub.update', [13, {
        enabled: false,
        pool: 2,
        schedule: {
          dom: '*',
          dow: '*',
          hour: '*',
          minute: '0',
          month: '*',
        },
        threshold: 20,
      }]);
      expect(closed).toHaveBeenCalledWith(true);
    });

    it('renders no in-form Save — the panel footer owns it', async () => {
      expect(await loader.getHarnessOrNull(TnButtonHarness.with({ label: 'Save' }))).toBeNull();
    });
  });
});
