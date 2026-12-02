import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { ChartData, ChartOptions, TooltipItem } from 'chart.js';
import { MockDirective } from 'ng-mocks';
import { BaseChartDirective } from 'ng2-charts';
import { NgxSkeletonLoaderModule } from 'ngx-skeleton-loader';
import { of } from 'rxjs';
import { LocaleService } from 'app/modules/language/locale.service';
import { ThemeService } from 'app/modules/theme/theme.service';
import { WidgetResourcesService } from 'app/pages/dashboard/services/widget-resources.service';
import { SlotSize } from 'app/pages/dashboard/types/widget.interface';
import { WidgetCpuUsageRecentComponent } from 'app/pages/dashboard/widgets/cpu/widget-cpu-usage-recent/widget-cpu-usage-recent.component';

describe('WidgetCpuUsageRecentComponent', () => {
  let spectator: Spectator<WidgetCpuUsageRecentComponent>;
  const startDate = new Date('2024-07-23'); // 1721692740000

  const createComponent = createComponentFactory({
    component: WidgetCpuUsageRecentComponent,
    imports: [NgxSkeletonLoaderModule],
    declarations: [
      MockDirective(BaseChartDirective),
    ],
    providers: [
      mockProvider(
        WidgetResourcesService,
        {
          realtimeUpdates$: of({
            fields: {
              cpu: {
                cpu: {
                  usage: 10,
                  temp: 20,
                },
              },
            },
          }),
        },
      ),
      mockProvider(ThemeService, {
        currentTheme: jest.fn(() => ({
          blue: 'blue',
          orange: 'orange',
        })),
      }),
      mockProvider(LocaleService, {
        timezone: 'America/Los_Angeles',
        dateFormat: 'yyyy-MM-dd',
        timeFormat: 'hh:mm:ss aa',
      }),
    ],
  });
  // 15:56:33 in Los Angeles.
  const instant = new Date('2024-03-15T22:56:33Z').getTime();

  beforeEach(() => {
    spectator = createComponent({
      props: {
        size: SlotSize.Half,
      },
    });
    const dateNowStub = jest.fn(() => startDate.getTime());
    global.Date.now = dateNowStub;
  });

  it('shows title', () => {
    expect(spectator.query('h3')).toHaveText('CPU Recent Usage');
  });

  it('shows a chart with cpu usage', () => {
    const chart = spectator.query(BaseChartDirective)!;
    expect(chart).not.toBeNull();
    expect(chart.type).toBe('line');

    const data = chart.data as ChartData<'line'>;
    expect(data).toMatchObject({
      datasets: [
        {
          label: 'Usage',
          data: expect.arrayContaining([
            expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) }),
          ]),
          pointBackgroundColor: 'blue',
        },
      ],
    });
  });

  it('labels the time axis on the NAS clock in the preferred time format', () => {
    const options = spectator.query(BaseChartDirective)!.options as ChartOptions<'line'>;
    const callback = options.scales!.x!.ticks!.callback as (value: number) => string;

    expect(callback(instant)).toBe('03:56:33 PM');
  });

  it('titles the tooltip with the NAS date and time and the NAS time zone', () => {
    const options = spectator.query(BaseChartDirective)!.options as ChartOptions<'line'>;
    const title = options.plugins!.tooltip!.callbacks!.title as (items: TooltipItem<'line'>[]) => string;

    expect(title([{ parsed: { x: instant } } as TooltipItem<'line'>]))
      .toBe('2024-03-15 03:56:33 PM (America/Los_Angeles)');
  });
});
