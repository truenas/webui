import { Spectator, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { format } from 'date-fns';
import { MockComponent } from 'ng-mocks';
import { BehaviorSubject, of } from 'rxjs';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ReportingGraphName } from 'app/enums/reporting.enum';
import { Preferences } from 'app/interfaces/preferences.interface';
import { ReportingData } from 'app/interfaces/reporting.interface';
import { FormatDateTimePipe } from 'app/modules/dates/pipes/format-date-time/format-datetime.pipe';
import { ThemeService } from 'app/modules/theme/theme.service';
import { LineChartComponent } from 'app/pages/reports-dashboard/components/line-chart/line-chart.component';
import { ReportComponent } from 'app/pages/reports-dashboard/components/report/report.component';
import { LegendDataWithStackedTotalHtml, Report } from 'app/pages/reports-dashboard/interfaces/report.interface';
import { ReportsService } from 'app/pages/reports-dashboard/reports.service';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';
import { selectTimezone } from 'app/store/system-config/system-config.selectors';

const fakeLegendData = {
  chartId: 'chart-uuid-selected-report',
  x: Date.now(),
} as LegendDataWithStackedTotalHtml;

const mockReportingData: ReportingData = {
  name: 'cpu',
  legend: ['user', 'system', 'idle'],
  data: [
    [Date.now() / 1000 - 3600, 10, 5, 85],
    [Date.now() / 1000 - 1800, 15, 8, 77],
    [Date.now() / 1000, 12, 6, 82],
  ],
} as ReportingData;

const mockThemeColors = ['#ff0000', '#00ff00', '#0000ff'];

describe('ReportComponent', () => {
  let spectator: Spectator<ReportComponent>;
  let mockLineChart: jest.Mocked<LineChartComponent>;

  const createComponent = createComponentFactory({
    component: ReportComponent,
    overrideComponents: [
      [
        ReportComponent,
        {
          remove: { imports: [LineChartComponent] },
          add: { imports: [MockComponent(LineChartComponent)] },
        },
      ],
    ],
    providers: [
      mockProvider(FormatDateTimePipe, {
        transform: jest.fn((date) => {
          return format(typeof date === 'string' ? Date.parse(date) : date as number | Date, 'yyyy-MM-dd HH:mm:ss');
        }),
      }),
      mockProvider(ReportsService, {
        legendEventEmitterObs$: of(fakeLegendData),
        getNetData: jest.fn(() => of(mockReportingData)),
      }),
      mockProvider(ThemeService, {
        activeTheme$: new BehaviorSubject('ix-dark'),
        getColorPattern: jest.fn(() => mockThemeColors),
        currentTheme: jest.fn(() => ({ fg2: '#ffffff' })),
      }),
      provideMockStore({
        selectors: [
          {
            selector: selectPreferences,
            value: {
              autoRefreshReports: false,
            } as Preferences,
          },
          {
            selector: selectTimezone,
            value: 'America/New_York',
          },
        ],
      }),
      mockAuth(),
    ],
  });

  beforeEach(() => {
    mockLineChart = {
      chart: { resize: jest.fn(), destroy: jest.fn() },
      render: jest.fn(),
      resize: jest.fn(),
    } as unknown as jest.Mocked<LineChartComponent>;
  });

  it('shows legend values only for the target report', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    jest.spyOn(require('uuid'), 'v4').mockReturnValue('uuid-selected-report');
    spectator = createComponent({
      props: {
        report: {
          name: 'cpu',
          title: 'CPU Usage',
          vertical_label: '%',
        } as Report,
      },
    });
    expect(spectator.component.shouldShowLegendValue).toBeTruthy();
  });

  it('hides legend values for other reports', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    jest.spyOn(require('uuid'), 'v4').mockReturnValue('uuid-another-report');
    spectator = createComponent({
      props: {
        report: {
          name: 'cpu',
          title: 'CPU Usage',
          vertical_label: '%',
        } as Report,
      },
    });
    expect(spectator.component.shouldShowLegendValue).toBeFalsy();
  });

  describe('resize functionality', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      spectator = createComponent({
        props: {
          report: {
            name: 'cpu',
            title: 'CPU Usage',
            vertical_label: '%',
          } as Report,
        },
      });
      // Mock the line chart component
      Object.defineProperty(spectator.component, 'lineChart', {
        value: jest.fn(() => mockLineChart),
        configurable: true,
      });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should initialize viewport change detection on init', () => {
      // Spectator already ran ngOnInit; calling it again would subscribe to resize twice.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((spectator.component as any).resizeSubscription).toBeDefined();
    });

    it('should resize chart when window resize event occurs', () => {
      spectator.component.isReady = true;

      // Trigger window resize event
      global.dispatchEvent(new Event('resize'));

      // Fast-forward past the 100ms debounce and the setTimeout in resizeChart
      jest.advanceTimersByTime(200);

      expect(mockLineChart.resize).toHaveBeenCalled();
    });

    it('should not resize chart before component is ready', () => {
      spectator.component.isReady = false;

      // Trigger window resize event
      global.dispatchEvent(new Event('resize'));

      // Fast-forward past the 100ms debounce and the setTimeout in resizeChart
      jest.advanceTimersByTime(200);

      expect(mockLineChart.resize).not.toHaveBeenCalled();
    });

    it('should resize chart when menu state changes', () => {
      // Trigger resize manually - need to use setTimeout like the actual code
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (spectator.component as any).resizeChart();

      // Fast-forward only the setTimeout(0) in resizeChart. Running every timer would also fire the
      // 1s `isReady` timeout, and the zoneless scheduler would then render the real line chart.
      jest.advanceTimersByTime(0);

      expect(mockLineChart.resize).toHaveBeenCalled();
    });

    it('should handle resize when line chart is not available', () => {
      Object.defineProperty(spectator.component, 'lineChart', {
        value: jest.fn((): null => null),
        configurable: true,
      });

      expect(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (spectator.component as any).resizeChart();
      }).not.toThrow();
    });

    it('should unsubscribe from resize events on destroy', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const subscription = (spectator.component as any).resizeSubscription;

      jest.spyOn(subscription, 'unsubscribe');
      spectator.component.ngOnDestroy();

      expect(subscription.unsubscribe).toHaveBeenCalled();
    });
  });

  describe('zoom functionality', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: {
          report: {
            name: 'cpu',
            title: 'CPU Usage',
            vertical_label: '%',
          } as Report,
        },
      });
    });

    it('should zoom in when timeZoomIn is called', () => {
      spectator.component.ngOnInit();
      // Set zoom level to allow zooming in (not at max)
      spectator.component.zoomLevelIndex = 3;
      const initialZoomIndex = spectator.component.zoomLevelIndex;

      spectator.component.timeZoomIn();

      expect(spectator.component.zoomLevelIndex).toBe(initialZoomIndex + 1);
      expect(spectator.component.customZoom).toBe(false);
    });

    it('should zoom out when timeZoomOut is called', () => {
      spectator.component.ngOnInit();
      spectator.component.zoomLevelIndex = 2; // Set to a level that allows zooming out

      spectator.component.timeZoomOut();

      expect(spectator.component.zoomLevelIndex).toBe(1);
      expect(spectator.component.customZoom).toBe(false);
    });

    it('should reset zoom to maximum level when timeZoomReset is called', () => {
      spectator.component.ngOnInit();
      spectator.component.zoomLevelIndex = 1;
      spectator.component.customZoom = true;

      spectator.component.timeZoomReset();

      expect(spectator.component.zoomLevelIndex).toBe(spectator.component.zoomLevelMax);
      expect(spectator.component.customZoom).toBe(false);
    });

    it('should not zoom in beyond maximum level', () => {
      spectator.component.ngOnInit();
      spectator.component.zoomLevelIndex = spectator.component.zoomLevelMax;
      const initialIndex = spectator.component.zoomLevelIndex;

      spectator.component.timeZoomIn();

      expect(spectator.component.zoomLevelIndex).toBe(initialIndex);
    });

    it('should not zoom out beyond minimum level', () => {
      spectator.component.ngOnInit();
      spectator.component.zoomLevelIndex = 0;

      spectator.component.timeZoomOut();

      expect(spectator.component.zoomLevelIndex).toBe(0);
    });

    it('should handle custom zoom range changes', () => {
      spectator.component.ngOnInit();
      const startDate = Date.now() - 3600000;
      const endDate = Date.now();

      spectator.component.onZoomChange([startDate, endDate]);

      expect(spectator.component.currentStartDate).toBe(startDate);
      expect(spectator.component.currentEndDate).toBe(endDate);
      expect(spectator.component.customZoom).toBe(true);
    });
  });

  describe('chart data and rendering', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: {
          report: {
            name: 'cpu',
            title: 'CPU Usage',
            vertical_label: '%',
          } as Report,
        },
      });
    });

    it('should determine if chart should be stacked', () => {
      spectator.component.data = { name: ReportingGraphName.Cpu } as ReportingData;
      expect(spectator.component.isStacked).toBe(true);

      spectator.component.data = { name: ReportingGraphName.Memory } as ReportingData;
      expect(spectator.component.isStacked).toBe(false);
    });

    it('should determine if total should be shown', () => {
      spectator.component.data = { name: ReportingGraphName.Memory } as ReportingData;
      expect(spectator.component.shouldShowTotal).toBe(true);

      spectator.component.data = { name: ReportingGraphName.Cpu } as ReportingData;
      expect(spectator.component.shouldShowTotal).toBe(false);
    });

    it('should format report title with identifier', () => {
      // Create a simple test without triggering ngOnChanges
      const component = spectator.component;

      // Directly test the reportTitle getter logic
      jest.spyOn(component, 'report').mockReturnValue({
        title: 'Disk {identifier} Usage',
      } as Report);
      jest.spyOn(component, 'identifier').mockReturnValue('sda');

      const result = component.reportTitle;
      expect(result).toBe('Disk sda Usage');
    });

    it('should handle report title without identifier placeholder', () => {
      const component = spectator.component;

      // Directly test the reportTitle getter logic
      jest.spyOn(component, 'report').mockReturnValue({
        title: 'CPU Usage',
      } as Report);
      jest.spyOn(component, 'identifier').mockReturnValue('cpu0');

      const result = component.reportTitle;
      expect(result).toBe('CPU Usage');
    });

    it('should set chart colors from theme service', () => {
      spectator.component.ngOnInit();

      expect(spectator.component.chartColors).toEqual(mockThemeColors);
    });

    it('ignores theme re-emissions that carry the same theme', () => {
      const themeService = spectator.inject(ThemeService);
      const activeTheme$ = themeService.activeTheme$ as BehaviorSubject<string>;
      spectator.component.ngOnInit();
      jest.mocked(themeService.getColorPattern).mockClear();

      // Every preferences write re-emits the current theme, and getColorPattern()
      // returns a fresh array with randomised tail colors -- repainting on those
      // would reshuffle the series on something like a sidenav toggle.
      activeTheme$.next('ix-dark');
      expect(themeService.getColorPattern).not.toHaveBeenCalled();

      activeTheme$.next('ix-blue');
      expect(themeService.getColorPattern).toHaveBeenCalled();
    });

    it('should update timezone from store', () => {
      spectator.component.ngOnInit();

      expect(spectator.component.timezone).toBe('America/New_York');
    });
  });

  describe('range with no data', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      spectator = createComponent({
        props: {
          report: {
            name: 'cpu',
            title: 'CPU Usage',
            vertical_label: '%',
          } as Report,
        },
      });
      jest.advanceTimersByTime(1000);
      spectator.detectComponentChanges();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('draws the chart and the legend while the range has data', () => {
      expect(spectator.query('ix-linechart')).toExist();
      expect(spectator.query('table.legend-table')).toExist();
      expect(spectator.query('tn-empty')).not.toExist();
    });

    it('drops the hover Time and Total once a fetched range comes back empty', () => {
      spectator.component.legendData = {
        chartId: spectator.component.chartId,
        xHTML: '2026-12-17 01:00:00',
        stackedTotalHTML: '5 GiB',
      } as LegendDataWithStackedTotalHtml;
      spectator.component.data = { ...mockReportingData, name: ReportingGraphName.Memory } as ReportingData;
      spectator.detectComponentChanges();
      expect(spectator.query('section.legend')).toHaveText('Total');

      jest.mocked(spectator.inject(ReportsService).getNetData).mockReturnValue(of({
        ...mockReportingData,
        name: ReportingGraphName.Memory,
        legend: [],
        data: [],
      } as ReportingData));
      spectator.component.stepBack();
      spectator.detectComponentChanges();

      expect(spectator.query('tn-empty')).toHaveText('No Data');
      expect(spectator.query('section.legend')).not.toHaveText('Time');
      expect(spectator.query('section.legend')).not.toHaveText('Total');
      expect(spectator.component.legendData).toEqual({});
    });

    it('swaps the chart for an empty state and hides the legend when stepping to a range with no data', () => {
      spectator.component.data = { ...mockReportingData, legend: [], data: [] } as ReportingData;
      spectator.detectComponentChanges();

      expect(spectator.query('ix-linechart')).not.toExist();
      expect(spectator.query('table.legend-table')).not.toExist();
      expect(spectator.query('tn-empty')).toHaveText('No Data');
      expect(spectator.query('tn-empty')).toHaveText('Nothing was recorded for this time range.');
    });
  });
});
