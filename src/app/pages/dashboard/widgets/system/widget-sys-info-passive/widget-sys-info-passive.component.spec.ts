import { Router } from '@angular/router';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { TnTooltipDirective } from '@truenas/ui-components';
import { BehaviorSubject, of } from 'rxjs';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ProductType } from 'app/enums/product-type.enum';
import { LoadingState } from 'app/helpers/operators/to-loading-state.helper';
import { License, SystemInfo, ContractType } from 'app/interfaces/system-info.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { selectUpdateJobForPassiveNode } from 'app/modules/jobs/store/job.selectors';
import { LocaleService } from 'app/modules/language/locale.service';
import { WidgetResourcesService } from 'app/pages/dashboard/services/widget-resources.service';
import { SlotSize } from 'app/pages/dashboard/types/widget.interface';
import { WidgetSysInfoPassiveComponent } from 'app/pages/dashboard/widgets/system/widget-sys-info-passive/widget-sys-info-passive.component';
import { selectCanFailover, selectIsHaEnabled, selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';
import {
  selectIsIxHardware,
  selectProductType,
  selectHasEnclosureSupport,
} from 'app/store/system-info/system-info.selectors';

describe('WidgetSysInfoPassiveComponent', () => {
  let spectator: Spectator<WidgetSysInfoPassiveComponent>;
  let store$: MockStore;
  const refreshInterval$ = new BehaviorSubject<number>(0);

  const dashboardSystemInfo = {
    remote_info: {
      platform: 'TRUENAS-M40-HA',
      version: '25.10.0-MASTER-20250126-184805',
      license: {
        contract_type: ContractType.Gold,
        expires_at: { $type: 'date', $value: '2025-01-01' },
      } as License,
      system_serial: 'AA-00002',
      hostname: 'test-hostname-b',
      uptime_seconds: 77.915545062,
      datetime: {
        $date: 1710491651000,
      },
    } as SystemInfo,
  } as SystemInfo;

  const createComponent = createComponentFactory({
    component: WidgetSysInfoPassiveComponent,
    providers: [
      mockAuth(),
      mockProvider(DialogService),
      mockProvider(Router),
      mockProvider(LocaleService, {
        timezone: 'America/Los_Angeles',
        getShortTimeFormat: () => 'hh:mm aa',
        getDateFromString: (date: string) => new Date(date),
        getPreferredDateFormat: () => 'yyyy-MM-dd',
      }),
      provideMockStore({
        selectors: [
          {
            selector: selectProductType,
            value: ProductType.Enterprise,
          },
          {
            selector: selectHasEnclosureSupport,
            value: true,
          },
          {
            selector: selectIsIxHardware,
            value: true,
          },
          {
            selector: selectIsHaLicensed,
            value: true,
          },
          {
            selector: selectIsHaEnabled,
            value: true,
          },
          {
            selector: selectCanFailover,
            value: true,
          },
          {
            selector: selectUpdateJobForPassiveNode,
            value: null,
          },
        ],
      }),
    ],
  });

  beforeEach(() => {
    // 15:56:33 in Los Angeles.
    jest.useFakeTimers().setSystemTime(new Date('2024-03-15T22:56:33Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('system info remote_info is loaded', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: {
          size: SlotSize.Full,
        },
        providers: [
          mockProvider(WidgetResourcesService, {
            dashboardSystemInfo$: of({
              isLoading: false,
              error: null,
              value: dashboardSystemInfo,
            } as LoadingState<SystemInfo>),
            updateAvailable$: of(true),
            refreshInterval$,
          }),
        ],
      });
      store$ = spectator.inject(MockStore);
    });

    it('checks title', () => {
      expect(spectator.query('.header h3')).toHaveText('System Information standby');
    });

    it('checks system info rows', () => {
      // TODO: replace with TnListItemHarness once @truenas/ui-components ships one.
      const items = spectator.queryAll('tn-list-item')
        .map((item) => item.textContent!.replace(/\s+/g, ' ').trim());
      expect(items).toEqual([
        'Platform: TRUENAS-M40-HA',
        'Edition: Enterprise',
        'Version: 25.10.0-MASTER-20250126-184805',
        'Support License: Gold Contract Expires on 2025-01-01',
        'System Serial: AA-00002',
        'Uptime: 1 minute 17 seconds as of 03:56 PM (America/Los_Angeles)',
      ]);
    });

    it('gives the values that can be cut off a tooltip with the full text', () => {
      store$.overrideSelector(selectIsIxHardware, false);
      store$.refreshState();
      spectator.detectChanges();

      const tooltips = spectator.queryAll(TnTooltipDirective)
        .map((tooltip) => tooltip.message());
      expect(tooltips).toContain('test-hostname-b');
      expect(tooltips).toContain('1 minute 17 seconds as of 03:56 PM (America/Los_Angeles)');
    });

    it('checks Uptime changed over time', () => {
      const initialUptime = spectator.component.uptime();
      const initialDatetime = spectator.component.datetime();

      jest.advanceTimersByTime(5000);
      refreshInterval$.next(1);

      spectator.detectChanges();

      const updatedUptime = spectator.component.uptime();
      const updatedDatetime = spectator.component.datetime();

      expect(updatedUptime).toBeGreaterThan(initialUptime);
      expect(updatedDatetime).toBe(initialDatetime);
    });

    it('checks unlicensed HA system', () => {
      store$.overrideSelector(selectIsHaLicensed, false);
      store$.refreshState();
      spectator.detectChanges();

      expect(spectator.query('.container.empty h3 div')).toHaveText('This system is not licensed for HA.');
      expect(spectator.query('.container.empty h3 small')).toHaveText('Configure dashboard to edit this card.');
    });

    it('shows hostname near product image when system serial is present', () => {
      expect(spectator.query('.hostname')!.textContent!.trim()).toBe('test-hostname-b');
    });
  });

  describe('system info remote_info is not loaded - waiting for standby controller', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: {
          size: SlotSize.Full,
        },
        providers: [
          mockProvider(WidgetResourcesService, {
            dashboardSystemInfo$: of({
              isLoading: false,
              error: null,
              value: { ...dashboardSystemInfo, remote_info: null },
            } as LoadingState<SystemInfo>),
            updateAvailable$: of(true),
            refreshInterval$,
          }),
        ],
      });
      store$ = spectator.inject(MockStore);
    });

    it('shows "Waiting for standby controller" content', () => {
      store$.overrideSelector(selectCanFailover, false);
      store$.overrideSelector(selectIsHaEnabled, false);

      store$.refreshState();
      spectator.detectChanges();

      expect(spectator.query('.container.empty h3')).toHaveText('Waiting for standby controller');
    });
  });
});
