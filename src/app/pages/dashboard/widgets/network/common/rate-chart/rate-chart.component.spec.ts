import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { ChartOptions, TooltipItem } from 'chart.js';
import { ViewChartAreaComponent } from 'app/modules/charts/view-chart-area/view-chart-area.component';
import { LocaleService } from 'app/modules/language/locale.service';
import { FileSizePipe } from 'app/modules/pipes/file-size/file-size.pipe';
import { NetworkSpeedPipe } from 'app/modules/pipes/network-speed/network-speed.pipe';
import { RateChartComponent } from 'app/pages/dashboard/widgets/network/common/rate-chart/rate-chart.component';

// TODO: Update when fix is ready
// See https://github.com/help-me-mom/ng-mocks/issues/8634

@Component({
  selector: 'ix-view-chart-area-mock',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ViewChartAreaMockComponent {
  data = input();
  options = input();
}

describe('RateChartComponent', () => {
  let spectator: Spectator<RateChartComponent>;
  const createComponent = createComponentFactory({
    component: RateChartComponent,
    overrideComponents: [
      [RateChartComponent, {
        add: {
          imports: [ViewChartAreaMockComponent],
          template: '<ix-view-chart-area-mock [data]="data()" [options]="options()"></ix-view-chart-area-mock>',
        },
        remove: { imports: [ViewChartAreaComponent] },
      }],
    ],
    providers: [
      mockProvider(LocaleService, {
        timezone: 'America/Los_Angeles',
        timeFormat: 'hh:mm:ss aa',
        dateFormat: 'yyyy-MM-dd',
        getShortTimeFormat: () => 'hh:mm aa',
      }),
      NetworkSpeedPipe,
      FileSizePipe,
    ],
    detectChanges: false,
  });

  beforeEach(() => {
    spectator = createComponent();
  });

  it('shows a chart with network traffic', () => {
    spectator.setInput('data', { datasets: [], labels: [] });
    spectator.detectChanges();

    const chart = spectator.query(ViewChartAreaMockComponent)!;
    expect(chart).toBeTruthy();

    const data = chart.data();
    expect(data).toMatchObject({
      datasets: [],
      labels: [],
    });
  });

  it('defaults to bits unit (b) for network traffic', () => {
    spectator.detectChanges();

    const chart = spectator.query(ViewChartAreaMockComponent)!;
    expect(chart).toBeTruthy();

    // Verify component uses default 'b' unit
    expect(spectator.component.unit()).toBe('b');
  });

  it('uses bytes unit (B) when specified for disk I/O', () => {
    spectator.setInput('unit', 'B');
    spectator.detectChanges();

    const chart = spectator.query(ViewChartAreaMockComponent)!;
    expect(chart).toBeTruthy();

    // Verify component uses 'B' unit
    expect(spectator.component.unit()).toBe('B');
  });

  it('formats network traffic with decimal base (base 10) for bits', () => {
    spectator.setInput('data', { datasets: [], labels: [] });
    spectator.detectChanges();

    const chart = spectator.query(ViewChartAreaMockComponent)!;
    const options = chart.options() as ChartOptions<'line'>;

    // Test Y-axis callback
    // 1,000,000 bits = 1 Mb (decimal, base 10)
    const yAxisCallback = options.scales!.y!.ticks!.callback as (value: number) => string | number;
    expect(yAxisCallback.call({}, 1000000)).toBe('1 Mb/s');

    // Test tooltip callback
    const tooltipCallback = options.plugins!.tooltip!.callbacks!.label as (item: TooltipItem<'line'>) => string;
    const mockTooltipItem = {
      parsed: { y: 1000000 },
      dataset: { label: 'Upload' },
    } as TooltipItem<'line'>;
    expect(tooltipCallback(mockTooltipItem)).toBe('Upload: 1 Mb/s');
  });

  it('formats disk I/O with binary base (base 2) for bytes without rate suffix', () => {
    spectator.setInput('data', { datasets: [], labels: [] });
    spectator.setInput('unit', 'B');
    spectator.detectChanges();

    const chart = spectator.query(ViewChartAreaMockComponent)!;
    const options = chart.options() as ChartOptions<'line'>;

    // Test Y-axis callback
    // 1,048,576 bytes = 1 MiB (binary, base 2) without /s suffix
    const yAxisCallback = options.scales!.y!.ticks!.callback as (value: number) => string | number;
    expect(yAxisCallback.call({}, 1048576)).toBe('1 MiB');

    // Test tooltip callback
    const tooltipCallback = options.plugins!.tooltip!.callbacks!.label as (item: TooltipItem<'line'>) => string;
    const mockTooltipItem = {
      parsed: { y: 1048576 },
      dataset: { label: 'Read' },
    } as TooltipItem<'line'>;
    expect(tooltipCallback(mockTooltipItem)).toBe('Read: 1 MiB');
  });

  it('labels the time axis on the NAS clock in the short preferred time format', () => {
    spectator.setInput('data', { datasets: [], labels: [] });
    spectator.detectChanges();

    const options = spectator.query(ViewChartAreaMockComponent)!.options() as ChartOptions<'line'>;
    const xAxisCallback = options.scales!.x!.ticks!.callback as (value: number) => string;

    // 15:56:33 in Los Angeles.
    expect(xAxisCallback(new Date('2024-03-15T22:56:33Z').getTime())).toBe('03:56 PM');
  });

  it('titles the tooltip with the NAS date and time and the NAS time zone', () => {
    spectator.setInput('data', { datasets: [], labels: [] });
    spectator.detectChanges();

    const options = spectator.query(ViewChartAreaMockComponent)!.options() as ChartOptions<'line'>;
    const title = options.plugins!.tooltip!.callbacks!.title as (items: TooltipItem<'line'>[]) => string;
    const item = { parsed: { x: new Date('2024-03-15T22:56:33Z').getTime() } } as TooltipItem<'line'>;

    expect(title([item])).toBe('2024-03-15 03:56:33 PM (America/Los_Angeles)');
  });

  it('handles zero values correctly with rate suffix for bits', () => {
    spectator.setInput('data', { datasets: [], labels: [] });
    spectator.detectChanges();

    const chart = spectator.query(ViewChartAreaMockComponent)!;
    const options = chart.options() as ChartOptions<'line'>;

    const yAxisCallback = options.scales!.y!.ticks!.callback as (value: number) => string | number;
    expect(yAxisCallback.call({}, 0)).toBe('0/s');

    const tooltipCallback = options.plugins!.tooltip!.callbacks!.label as (item: TooltipItem<'line'>) => string;
    const mockTooltipItem = {
      parsed: { y: 0 },
      dataset: { label: 'Test' },
    } as TooltipItem<'line'>;
    expect(tooltipCallback(mockTooltipItem)).toBe('Test: 0/s');
  });

  it('handles zero values correctly without rate suffix for bytes', () => {
    spectator.setInput('data', { datasets: [], labels: [] });
    spectator.setInput('unit', 'B');
    spectator.detectChanges();

    const chart = spectator.query(ViewChartAreaMockComponent)!;
    const options = chart.options() as ChartOptions<'line'>;

    const yAxisCallback = options.scales!.y!.ticks!.callback as (value: number) => string | number;
    expect(yAxisCallback.call({}, 0)).toBe('0');

    const tooltipCallback = options.plugins!.tooltip!.callbacks!.label as (item: TooltipItem<'line'>) => string;
    const mockTooltipItem = {
      parsed: { y: 0 },
      dataset: { label: 'Test' },
    } as TooltipItem<'line'>;
    expect(tooltipCallback(mockTooltipItem)).toBe('Test: 0');
  });
});
