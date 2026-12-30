import { Spectator, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import Dygraph, { dygraphs } from 'dygraphs';
import { mockApi } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ReportingGraphName } from 'app/enums/reporting.enum';
import { ReportingData } from 'app/interfaces/reporting.interface';
import { LocaleService } from 'app/modules/language/locale.service';
import { ThemeService } from 'app/modules/theme/theme.service';
import { LineChartComponent } from 'app/pages/reports-dashboard/components/line-chart/line-chart.component';
import { Report } from 'app/pages/reports-dashboard/interfaces/report.interface';
import { ReportsService } from 'app/pages/reports-dashboard/reports.service';
import { PlotterService } from 'app/pages/reports-dashboard/services/plotter.service';

const fakeLegend = {
  series: [] as dygraphs.SeriesLegendData[],
} as dygraphs.LegendData;

const mockReportingData: ReportingData = {
  name: 'cpu',
  legend: ['user', 'system', 'idle'],
  data: [
    [Date.now() / 1000 - 3600, 10, 5, 85],
    [Date.now() / 1000 - 1800, 15, 8, 77],
    [Date.now() / 1000, 12, 6, 82],
  ],
} as ReportingData;

const mockReport: Report = {
  name: 'cpu',
  title: 'CPU Usage',
  vertical_label: '%',
} as Report;

const mockTheme = {
  fg2: '#ffffff',
};

const mockColors = ['#ff0000', '#00ff00', '#0000ff'];

// Mock Dygraph constructor
jest.mock('dygraphs', () => {
  const mockDygraph = jest.fn().mockImplementation(() => ({
    updateOptions: jest.fn(),
    resize: jest.fn(),
    destroy: jest.fn(),
    axes_: [{ maxyval: 100 }],
  }));

  const { dateAxisLabelFormatter } = jest.requireActual<{ dateAxisLabelFormatter: unknown }>('dygraphs');

  return {
    __esModule: true,
    default: Object.assign(mockDygraph, { dateAxisLabelFormatter }),
    dygraphs: {
      LegendData: {},
      SeriesLegendData: {},
    },
  };
});

describe('LineChartComponent', () => {
  let spectator: Spectator<LineChartComponent>;

  const createComponent = createComponentFactory({
    component: LineChartComponent,
    providers: [
      mockApi(),
      mockProvider(ReportsService, {
        emitLegendEvent: jest.fn(),
      }),
      mockProvider(PlotterService, {
        getSmoothPlotter: jest.fn(() => 'smoothPlotter'),
      }),
      mockProvider(LocaleService, {
        getShortTimeFormat: jest.fn(() => 'HH:mm'),
        getPreferredTimeFormat: jest.fn(() => 'HH:mm:ss'),
      }),
      mockProvider(ThemeService, {
        currentTheme: jest.fn(() => mockTheme),
      }),
      provideMockStore(),
      mockAuth(),
    ],
  });

  beforeEach(() => {
    spectator = createComponent({
      props: {
        chartId: 'test-chart-id',
        chartColors: mockColors,
        data: mockReportingData,
        report: mockReport,
        timezone: 'America/New_York',
        stacked: false,
        labelY: 'Percentage',
      },
    });
  });

  it('should create', () => {
    expect(spectator.component).toBeTruthy();
  });

  it('sets legend formatter', () => {
    spectator.component.legendFormatter(fakeLegend);
    expect(spectator.inject(ReportsService).emitLegendEvent).toHaveBeenCalledWith({
      ...fakeLegend,
      chartId: 'test-chart-id',
    });
  });

  describe('rendering', () => {
    it('builds the chart once when data is already set before the view initializes', () => {
      // ngOnChanges gets there first, so ngAfterViewInit must not construct a
      // second Dygraph and orphan the first one's resize listener.
      expect(Dygraph as unknown as jest.Mock).toHaveBeenCalledTimes(1);
    });

    it('should not render when no data is available', () => {
      expect(() => {
        spectator.setInput('data', undefined);
      }).not.toThrow();
    });

    it('drops the previous chart when a range comes back with nothing to plot', () => {
      const chart = spectator.component.chart;

      spectator.setInput('data', { ...mockReportingData, legend: [], data: [] } as ReportingData);

      expect(chart.destroy).toHaveBeenCalled();
      expect(spectator.component.chart).toBeUndefined();
    });

    it('builds a new chart when data returns after an empty range', () => {
      const mockDygraph = Dygraph as unknown as jest.Mock;
      spectator.setInput('data', { ...mockReportingData, legend: [], data: [] } as ReportingData);
      const constructorCalls = mockDygraph.mock.calls.length;

      spectator.setInput('data', { ...mockReportingData });

      expect(mockDygraph).toHaveBeenCalledTimes(constructorCalls + 1);
      expect(spectator.component.chart).toBeDefined();
    });

    it('updates the existing chart instead of building a new one when data refreshes', () => {
      const mockDygraph = Dygraph as unknown as jest.Mock;
      const chart = spectator.component.chart;
      const constructorCalls = mockDygraph.mock.calls.length;

      spectator.setInput('data', {
        ...mockReportingData,
        data: [[Date.now() / 1000, 20, 10, 70]],
      } as ReportingData);

      expect(spectator.component.chart).toBe(chart);
      expect(mockDygraph).toHaveBeenCalledTimes(constructorCalls);
      expect(chart.updateOptions).toHaveBeenCalled();
    });

    it('passes the refreshed data and clears any drag-zoom window on update', () => {
      const timestamp = 1755000000;
      spectator.setInput('data', {
        ...mockReportingData,
        data: [[timestamp, 20, 10, 70]],
      } as ReportingData);

      const options = jest.mocked(spectator.component.chart.updateOptions).mock.lastCall[0];

      expect(options).toMatchObject({ dateWindow: null });
      expect((options as { file: [Date, ...number[]][] }).file).toEqual([[expect.any(Date), 20, 10, 70]]);
    });

    it('repaints the existing chart with the new palette when the theme changes', () => {
      const mockDygraph = Dygraph as unknown as jest.Mock;
      const chart = spectator.component.chart;
      const constructorCalls = mockDygraph.mock.calls.length;
      const newColors = ['#111111', '#222222', '#333333'];

      spectator.setInput('chartColors', newColors);

      const options = jest.mocked(chart.updateOptions).mock.lastCall[0];

      expect(mockDygraph).toHaveBeenCalledTimes(constructorCalls);
      expect(options).toMatchObject({ colors: newColors });
      // A recolour must not throw away the range the user zoomed into.
      expect(options).not.toHaveProperty('dateWindow');
    });
  });

  describe('resize functionality', () => {
    it('should resize existing chart', () => {
      const mockChart: Partial<Dygraph> = {
        resize: jest.fn(),
        destroy: jest.fn(),
      };
      spectator.component.chart = mockChart as Dygraph;

      spectator.component.resize();

      expect(mockChart.resize).toHaveBeenCalled();
    });

    it('should handle resize when chart is not available', () => {
      spectator.component.chart = null;

      expect(() => {
        spectator.component.resize();
      }).not.toThrow();
    });
  });

  describe('data processing', () => {
    it('should infer percentage units correctly', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const units = (spectator.component as any).inferUnits('Percentage');
      expect(units).toBe('%');
    });

    it('should infer temperature units correctly', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const units = (spectator.component as any).inferUnits('Temperature (Celsius)');
      expect(units).toBe('°');
    });

    it('should infer bytes units correctly', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const units = (spectator.component as any).inferUnits('Memory Usage (bytes)');
      expect(units).toBe('bytes');
    });

    it('should infer load units correctly', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const units = (spectator.component as any).inferUnits('System Load');
      expect(units).toBe('');
    });

    it('should format axis name for network interface', () => {
      spectator.setInput('report', { ...mockReport, name: ReportingGraphName.NetworkInterface });
      spectator.component.yLabelPrefix = 'Mb';

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const axisName = (spectator.component as any).formatAxisName();

      expect(axisName).toBe('Mb/s');
    });
  });

  describe('time axis labels', () => {
    // Dygraphs' own granularity numbers.
    const thirtySeconds = 11;
    const hourly = 17;
    const daily = 20;

    const formatTick = (date: Date, granularity: number): string => {
      const [, , options] = (Dygraph as unknown as jest.Mock).mock.lastCall as [unknown, unknown, dygraphs.Options];
      return options.axes.x.axisLabelFormatter(date, granularity, () => false, {} as Dygraph);
    };

    it('shows 24-hour times when the 24-hour format is preferred', () => {
      expect(formatTick(new Date(2026, 0, 20, 13, 15), hourly)).toBe('13:15');
      expect(formatTick(new Date(2026, 0, 20, 13, 15, 30), thirtySeconds)).toBe('13:15:30');
    });

    it('shows 12-hour times when a 12-hour format is preferred', () => {
      const locale = spectator.inject(LocaleService);
      jest.spyOn(locale, 'getShortTimeFormat').mockReturnValue('hh:mm aa');
      jest.spyOn(locale, 'getPreferredTimeFormat').mockReturnValue('hh:mm:ss aa');

      expect(formatTick(new Date(2026, 0, 20, 13, 15), hourly)).toBe('01:15 PM');
      expect(formatTick(new Date(2026, 0, 20, 13, 15, 30), thirtySeconds)).toBe('01:15:30 PM');
    });

    it('leaves day labels alone', () => {
      expect(formatTick(new Date(2026, 0, 20), daily)).toBe('20&#160;Jan');
    });
  });

  describe('axisLabelFormatter', () => {
    it('returns default formatted value', () => {
      const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();
      // Set labelY to a value that will trigger the warning in inferUnits
      spectator.setInput('labelY', 'Unknown Label');

      expect(spectator.component.axisLabelFormatter(500000)).toBe('500k');
      expect(consoleSpy).toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    it('returns formatted value when labelY is set', () => {
      spectator.setInput('labelY', 'Mebibytes');
      expect(spectator.component.axisLabelFormatter(500)).toBe('500');
    });

    it('returns formatted value when report name is NetworkInterface and less than 1000', () => {
      spectator.setInput('report', { name: ReportingGraphName.NetworkInterface } as Report);
      spectator.component.yLabelPrefix = 'Mb';
      expect(spectator.component.axisLabelFormatter(500)).toBe('0.5');
    });

    it('returns formatted value when report name is NetworkInterface and greater than 100', () => {
      spectator.setInput('report', { name: ReportingGraphName.NetworkInterface } as Report);
      spectator.component.yLabelPrefix = 'kb';
      expect(spectator.component.axisLabelFormatter(1500)).toBe('1.5');
    });

    it('converts seconds to minutes for UPS runtime', () => {
      jest.spyOn(console, 'warn').mockImplementation();
      const upsRuntimeData: ReportingData = {
        name: 'upsruntime',
        legend: ['runtime'],
        data: [[Date.now() / 1000, 120]],
      } as ReportingData;

      spectator.setInput('report', { name: ReportingGraphName.UpsRuntime } as Report);
      spectator.setInput('data', upsRuntimeData);
      spectator.setInput('labelY', 'seconds');
      spectator.component.units = 'Minutes';

      expect(spectator.component.axisLabelFormatter(120)).toBe('2');
    });

    it('converts seconds to hours for UPS runtime', () => {
      jest.spyOn(console, 'warn').mockImplementation();
      const upsRuntimeData: ReportingData = {
        name: 'upsruntime',
        legend: ['runtime'],
        data: [[Date.now() / 1000, 7200]],
      } as ReportingData;

      spectator.setInput('report', { name: ReportingGraphName.UpsRuntime } as Report);
      spectator.setInput('data', upsRuntimeData);
      spectator.setInput('labelY', 'seconds');
      spectator.component.units = 'Hours';

      expect(spectator.component.axisLabelFormatter(7200)).toBe('2');
    });

    it('converts seconds to days for UPS runtime', () => {
      jest.spyOn(console, 'warn').mockImplementation();
      const upsRuntimeData: ReportingData = {
        name: 'upsruntime',
        legend: ['runtime'],
        data: [[Date.now() / 1000, 86400]],
      } as ReportingData;

      spectator.setInput('report', { name: ReportingGraphName.UpsRuntime } as Report);
      spectator.setInput('data', upsRuntimeData);
      spectator.setInput('labelY', 'seconds');
      spectator.component.units = 'Days';

      expect(spectator.component.axisLabelFormatter(86400)).toBe('1');
    });

    it('returns seconds value when units is seconds for UPS runtime', () => {
      jest.spyOn(console, 'warn').mockImplementation();
      const upsRuntimeData: ReportingData = {
        name: 'upsruntime',
        legend: ['runtime'],
        data: [[Date.now() / 1000, 100]],
      } as ReportingData;

      spectator.setInput('report', { name: ReportingGraphName.UpsRuntime } as Report);
      spectator.setInput('data', upsRuntimeData);
      spectator.setInput('labelY', 'seconds');
      spectator.component.units = 'Seconds';

      expect(spectator.component.axisLabelFormatter(100)).toBe('100');
    });
  });

  describe('value conversion', () => {
    it('should convert values by kilo correctly', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = (spectator.component as any).convertByKilo(1500);

      expect(result.value).toBe(1.5);
      expect(result.suffix).toBe('k');
    });

    it('should convert large values to millions', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = (spectator.component as any).convertByKilo(2000000);

      expect(result.value).toBe(2);
      expect(result.suffix).toBe('m');
    });

    it('should not convert small values', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = (spectator.component as any).convertByKilo(500);

      expect(result.value).toBe(500);
      expect(result.suffix).toBe('');
    });
  });

  describe('cleanup', () => {
    it('should destroy chart on component destroy', () => {
      const mockChart: Partial<Dygraph> = {
        destroy: jest.fn(),
      };
      spectator.component.chart = mockChart as Dygraph;

      spectator.component.ngOnDestroy();

      expect(mockChart.destroy).toHaveBeenCalled();
    });

    it('should handle destroy when chart is null', () => {
      spectator.component.chart = null;

      expect(() => {
        spectator.component.ngOnDestroy();
      }).not.toThrow();
    });
  });
});
