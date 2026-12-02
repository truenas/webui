import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { BehaviorSubject, of } from 'rxjs';
import { LoadingState } from 'app/helpers/operators/to-loading-state.helper';
import { SystemInfo } from 'app/interfaces/system-info.interface';
import { LocaleService } from 'app/modules/language/locale.service';
import { WidgetResourcesService } from 'app/pages/dashboard/services/widget-resources.service';
import { SlotSize } from 'app/pages/dashboard/types/widget.interface';
import { WidgetDatapointComponent } from 'app/pages/dashboard/widgets/common/widget-datapoint/widget-datapoint.component';
import { WidgetSystemUptimeComponent } from 'app/pages/dashboard/widgets/system/widget-system-uptime/widget-system-uptime.component';

describe('WidgetSystemUptimeComponent', () => {
  let spectator: Spectator<WidgetSystemUptimeComponent>;
  const refreshInterval$ = new BehaviorSubject<number>(0);
  // 15:56:33 in Los Angeles.
  const now = new Date('2024-03-15T22:56:33Z');

  const createComponent = createComponentFactory({
    component: WidgetSystemUptimeComponent,
  });

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('has successful response', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: {
          size: SlotSize.Full,
        },
        providers: [
          mockProvider(LocaleService, {
            timezone: 'America/Los_Angeles',
            getShortTimeFormat: () => 'hh:mm aa',
          }),
          mockProvider(WidgetResourcesService, {
            dashboardSystemInfo$: of({
              value: {
                uptime_seconds: 83532.938532175,
                datetime: {
                  $date: 1710491651000,
                },
              } as SystemInfo,
              isLoading: false,
              error: null,
            } as LoadingState<SystemInfo>),
            refreshInterval$,
          }),
        ],
      });
    });

    it('renders System Uptime for the current system, as of the NAS time with its zone', () => {
      const widget = spectator.query(WidgetDatapointComponent)!;
      expect(widget).toBeTruthy();
      expect(widget.text()).toBe('23 hours 12 minutes as of 03:56 PM (America/Los_Angeles)');
      expect(widget.label()).toBe('System Uptime');
    });

    it('checks uptime and datetime changed over time', () => {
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
  });

  describe('no successful response', () => {
    beforeEach(() => {
      spectator = createComponent({
        providers: [
          mockProvider(LocaleService, {
            timezone: 'America/Los_Angeles',
            getShortTimeFormat: () => 'hh:mm aa',
          }),
          mockProvider(WidgetResourcesService, {
            dashboardSystemInfo$: of({
              isLoading: false,
              error: new Error('Fatal error'),
            } as LoadingState<SystemInfo>),
            refreshInterval$,
          }),
        ],
      });
    });

    it('shows an error when System Uptime cannot be determined', () => {
      expect(spectator.fixture.nativeElement).toHaveExactTrimmedText('Fatal error');
    });
  });
});
