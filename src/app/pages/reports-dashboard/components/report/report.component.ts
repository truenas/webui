import { KeyValuePipe } from '@angular/common';
import { Component, OnChanges, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef, input, viewChild, DOCUMENT, inject, effect } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardTitle, MatCardContent } from '@angular/material/card';
import { MatToolbarRow } from '@angular/material/toolbar';
import { MatTooltip } from '@angular/material/tooltip';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { TnIconComponent } from '@truenas/ui-components';
import {
  add, Duration, isToday, sub,
} from 'date-fns';
import { cloneDeep } from 'lodash-es';
import {
  BehaviorSubject, Subscription, timer, fromEvent,
} from 'rxjs';
import {
  delay, distinctUntilChanged, filter, skipWhile, throttleTime, debounceTime,
} from 'rxjs/operators';
import { v4 as uuidv4 } from 'uuid';
import { invalidDate } from 'app/constants/invalid-date';
import { oneDayMillis, oneHourMillis } from 'app/constants/time.constant';
import { toggleMenuDuration } from 'app/constants/toggle-menu-duration';
import { EmptyType } from 'app/enums/empty-type.enum';
import { ReportingGraphName } from 'app/enums/reporting.enum';
import { extractApiErrorDetails } from 'app/helpers/api.helper';
import { EmptyConfig } from 'app/interfaces/empty-config.interface';
import { ReportingData, ReportingDatabaseError } from 'app/interfaces/reporting.interface';
import { IxSimpleChanges } from 'app/interfaces/simple-changes.interface';
import { FormatDateTimePipe } from 'app/modules/dates/pipes/format-date-time/format-datetime.pipe';
import { IxDateComponent } from 'app/modules/dates/pipes/ix-date/ix-date.component';
import { EmptyComponent } from 'app/modules/empty/empty.component';
import { LocaleService } from 'app/modules/language/locale.service';
import { MapValuePipe } from 'app/modules/pipes/map-value/map-value.pipe';
import { TestDirective } from 'app/modules/test-id/test.directive';
import { ThemeService } from 'app/modules/theme/theme.service';
import { ignoreTranslation } from 'app/modules/translate/translate.helper';
import { LineChartComponent } from 'app/pages/reports-dashboard/components/line-chart/line-chart.component';
import { ReportStepDirection } from 'app/pages/reports-dashboard/enums/report-step-direction.enum';
import { ReportZoomLevel, zoomLevelLabels } from 'app/pages/reports-dashboard/enums/report-zoom-level.enum';
import {
  LegendDataWithStackedTotalHtml, Report, FetchReportParams, TimeAxisData, TimeData,
} from 'app/pages/reports-dashboard/interfaces/report.interface';
import { refreshInterval } from 'app/pages/reports-dashboard/reports.constants';
import { ReportsService } from 'app/pages/reports-dashboard/reports.service';
import { formatData, hasChartData } from 'app/pages/reports-dashboard/utils/report.utils';
import { AppState } from 'app/store';
import { selectTheme, waitForPreferences } from 'app/store/preferences/preferences.selectors';
import { selectTimezone } from 'app/store/system-config/system-config.selectors';

@Component({
  selector: 'ix-report',
  templateUrl: './report.component.html',
  styleUrls: ['./report.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatCard,
    MatToolbarRow,
    MatCardTitle,
    MatButton,
    MatTooltip,
    TestDirective,
    TnIconComponent,
    MatCardContent,
    LineChartComponent,
    IxDateComponent,
    EmptyComponent,
    TranslateModule,
    MapValuePipe,
    KeyValuePipe,
  ],
  providers: [
    FormatDateTimePipe,
  ],
})
export class ReportComponent implements OnInit, OnChanges, OnDestroy {
  translate = inject(TranslateService);
  private store$ = inject<Store<AppState>>(Store);
  private formatDateTimePipe = inject(FormatDateTimePipe);
  private themeService = inject(ThemeService);
  private reportsService = inject(ReportsService);
  private cdr = inject(ChangeDetectorRef);
  private localeService = inject(LocaleService);
  private document = inject<Document>(DOCUMENT);
  private destroyRef = inject(DestroyRef);

  private initialFetchTriggered = false;

  readonly localControls = input(true);
  readonly report = input.required<Report>();
  readonly identifier = input<string>();

  constructor() {
    // Effect to trigger initial data fetch when report becomes available
    effect(() => {
      const report = this.report();
      if (report && !this.initialFetchTriggered && this.currentStartDate !== undefined) {
        this.initialFetchTriggered = true;
        const rrdOptions = { start: this.currentStartDate, end: this.currentEndDate, step: '10' };
        const identifier = report.identifiers ? report.identifiers[0] : undefined;
        this.fetchReport$.next({ rrdOptions, identifier, report });
      }
    });
  }

  private readonly lineChart = viewChild(LineChartComponent);

  updateReport$ = new BehaviorSubject<IxSimpleChanges<this> | null>(null);
  fetchReport$ = new BehaviorSubject<FetchReportParams | null>(null);
  autoRefreshTimer: Subscription;
  autoRefreshEnabled: boolean;
  private resizeSubscription: Subscription;
  isReady = false;
  data: ReportingData | undefined;
  chartId = `chart-${uuidv4()}`;
  chartColors: string[];
  legendData: LegendDataWithStackedTotalHtml = {} as LegendDataWithStackedTotalHtml;
  subtitle: string = this.translate.instant('% of all cores');
  stepForwardDisabled = true;
  stepBackDisabled = false;
  timezone: string;
  lastEndDateForCurrentZoomLevel = {
    '60m': null as number | null,
    '24h': null as number | null,
    '7d': null as number | null,
    '1M': null as number | null,
    '6M': null as number | null,
  };

  currentStartDate: number;
  currentEndDate: number | undefined;
  customZoom = false;
  zoomLevelMax = Object.keys(ReportZoomLevel).length - 1;
  zoomLevelMin = 0;
  zoomLevelIndex = this.zoomLevelMax;
  zoomLevels: TimeAxisData[] = [
    { timespan: ReportZoomLevel.HalfYear, timeformat: "%b '%y", culling: 6 },
    { timespan: ReportZoomLevel.Month, timeformat: 'Week %W', culling: 4 },
    { timespan: ReportZoomLevel.Week, timeformat: '%d %b', culling: 6 },
    { timespan: ReportZoomLevel.Day, timeformat: '%a %H:%M', culling: 4 },
    { timespan: ReportZoomLevel.Hour, timeformat: '%H:%M', culling: 6 },
  ];

  readonly zoomLevelLabels = zoomLevelLabels;

  get reportTitle(): string {
    const trimmed = this.report().title.replace(/[()]/g, '');
    const identifier = this.identifier();
    return identifier ? trimmed.replace(/{identifier}/, identifier) : this.report().title;
  }

  get currentZoomLevel(): ReportZoomLevel {
    return this.zoomLevels[this.zoomLevelIndex].timespan;
  }

  get isStacked(): boolean {
    return [
      ReportingGraphName.Cpu,
      ReportingGraphName.Processes,
      ReportingGraphName.Uptime,
      ReportingGraphName.ZfsArcResult,
    ].includes(this.data?.name as ReportingGraphName);
  }

  get shouldShowTotal(): boolean {
    return [
      ReportingGraphName.ZfsArcResult,
      ReportingGraphName.Memory,
    ].includes(this.data?.name as ReportingGraphName);
  }

  protected readonly emptyRangeConf: EmptyConfig = {
    type: EmptyType.NoPageData,
    title: this.translate.instant('No Data'),
    message: this.translate.instant('Nothing was recorded for this time range.'),
  };

  /** Data came back for this range, but there is nothing in it to plot. */
  protected get isEmptyRange(): boolean {
    return Boolean(this.data) && !hasChartData(this.data);
  }

  get shouldShowLegendValue(): boolean {
    return this.chartId === this.legendData.chartId;
  }


  private initAutoRefresh(): void {
    this.autoRefreshTimer = timer(2000, refreshInterval).pipe(
      filter(() => this.autoRefreshEnabled),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      const rrdOptions = this.convertTimeSpan(this.currentZoomLevel);
      this.currentStartDate = rrdOptions.start;
      this.currentEndDate = rrdOptions.end;

      const identifier = this.report().identifiers ? this.report().identifiers[0] : undefined;
      this.fetchReport$.next({ rrdOptions, identifier, report: this.report() });
    });
  }

  ngOnChanges(changes: IxSimpleChanges<this>): void {
    const wasReportChanged = changes?.report?.firstChange
      || (changes.report.previousValue && !this.isReady)
      || (changes.report.previousValue.title !== changes.report.currentValue.title);

    if (wasReportChanged) {
      this.updateReport$.next(changes);
    }
  }

  ngOnInit(): void {
    // Initialize subscriptions
    this.reportsService.legendEventEmitterObs$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data: LegendDataWithStackedTotalHtml) => {
        const clone = { ...data };
        clone.xHTML = this.formatTime(data.x);
        this.legendData = clone as LegendDataWithStackedTotalHtml;
        this.cdr.markForCheck();
      },
    });

    // The store selector already dedupes, so the palette is only rebuilt on a real
    // theme change. That matters because getColorPattern() hands back a fresh array
    // with randomised tail colors -- repainting on a re-emission (every preferences
    // write) would reshuffle the series on something like a sidenav toggle.
    this.store$.select(selectTheme).pipe(
      filter(Boolean),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.chartColors = this.themeService.getColorPattern();
      // OnPush: without this the chart never sees the new palette.
      this.cdr.markForCheck();
    });

    this.store$
      .select(selectTimezone)
      .pipe(
        filter<string>((timezone) => !!timezone),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((timezone) => {
        this.timezone = timezone;
      });

    this.store$.pipe(
      waitForPreferences,
      filter(() => Boolean(this.lineChart()?.chart)),
      delay(toggleMenuDuration),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.resizeChart();
    });

    this.store$.pipe(
      waitForPreferences,
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((preferences) => {
      this.autoRefreshEnabled = preferences.autoRefreshReports;
      if (this.autoRefreshEnabled && !this.autoRefreshTimer) {
        this.initAutoRefresh();
      }
    });

    this.fetchReport$.pipe(
      filter((params) => !!params),
      throttleTime(100),
      skipWhile(() => this.document.hidden),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((params) => {
      this.fetchReportData(params);
    });

    this.updateReport$.pipe(
      filter<IxSimpleChanges<this>>((changes) => Boolean(changes?.report)),
      throttleTime(100),
      skipWhile(() => this.document.hidden),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((changes) => {
      this.applyChanges(changes);
    });

    // Initialize time range
    const { start, end } = this.convertTimeSpan(this.currentZoomLevel);
    this.currentStartDate = start;
    this.currentEndDate = end;
    this.stepForwardDisabled = true;

    if (!this.isReady) {
      setTimeout(() => {
        this.isReady = true;
        this.cdr.markForCheck();
      }, 1000);
    }

    // Setup viewport change detection for chart resizing
    this.initViewportChangeDetection();
  }

  ngOnDestroy(): void {
    this.resizeSubscription?.unsubscribe();
  }

  private formatTime(stamp: number): string {
    const result = this.formatDateTimePipe.transform(new Date(stamp));
    return result.toLowerCase() !== this.translate.instant(invalidDate).toLowerCase() ? result : '';
  }

  onZoomChange(interval: number[]): void {
    const [startDate, endDate] = interval;
    this.currentStartDate = startDate;
    this.currentEndDate = endDate;
    this.customZoom = true;
  }

  timeZoomReset(): void {
    this.zoomLevelIndex = this.zoomLevelMax;
    const rrdOptions = this.convertTimeSpan(this.currentZoomLevel);
    this.currentStartDate = rrdOptions.start;
    this.currentEndDate = rrdOptions.end;
    this.customZoom = false;
    const identifier = this.report().identifiers ? this.report().identifiers[0] : undefined;
    this.fetchReport$.next({ rrdOptions, identifier, report: this.report() });
    this.clearLastEndDateForCurrentZoomLevel();
  }

  private clearLastEndDateForCurrentZoomLevel(): void {
    Object.keys(this.lastEndDateForCurrentZoomLevel).forEach((key: ReportZoomLevel) => {
      this.lastEndDateForCurrentZoomLevel[key] = null;
    });
  }

  timeZoomIn(): void {
    if (this.zoomLevelIndex === this.zoomLevelMax) {
      return;
    }

    this.lastEndDateForCurrentZoomLevel[this.currentZoomLevel] = this.currentEndDate;
    this.zoomLevelIndex += 1;

    let currentDate = (this.currentStartDate + this.currentEndDate) / 2;

    if (this.stepForwardDisabled || isToday(this.currentEndDate)) {
      currentDate = this.currentEndDate;
    }

    const rrdOptions = this.convertTimeSpan(this.currentZoomLevel, ReportStepDirection.Backward, currentDate);

    this.currentStartDate = rrdOptions.start;
    this.currentEndDate = rrdOptions.end;
    this.customZoom = false;
    const identifier = this.report().identifiers ? this.report().identifiers[0] : undefined;
    this.fetchReport$.next({ rrdOptions, identifier, report: this.report() });
  }

  timeZoomOut(): void {
    if (this.zoomLevelIndex === this.zoomLevelMin) {
      return;
    }
    this.zoomLevelIndex -= 1;

    const halfPeriodMilliseconds = this.getHalfPeriodMilliseconds();

    let currentDate = this.lastEndDateForCurrentZoomLevel[this.currentZoomLevel]
      || ((this.currentStartDate + this.currentEndDate) / 2) + halfPeriodMilliseconds;

    if (this.stepForwardDisabled || isToday(this.currentEndDate)) {
      currentDate = this.currentEndDate;
    }

    const rrdOptions = this.convertTimeSpan(this.currentZoomLevel, ReportStepDirection.Backward, currentDate);

    this.currentStartDate = rrdOptions.start;
    this.currentEndDate = rrdOptions.end;
    this.customZoom = false;
    this.lastEndDateForCurrentZoomLevel[this.currentZoomLevel] = null;
    const identifier = this.report().identifiers ? this.report().identifiers[0] : undefined;
    this.fetchReport$.next({ rrdOptions, identifier, report: this.report() });
  }

  stepBack(): void {
    if (this.stepBackDisabled) {
      return;
    }

    this.clearLastEndDateForCurrentZoomLevel();

    const rrdOptions = this.convertTimeSpan(
      this.currentZoomLevel,
      ReportStepDirection.Backward,
      this.currentStartDate,
    );
    this.currentStartDate = rrdOptions.start;
    this.currentEndDate = rrdOptions.end;

    const identifier = this.report().identifiers ? this.report().identifiers[0] : undefined;
    this.fetchReport$.next({ rrdOptions, identifier, report: this.report() });
  }

  stepForward(): void {
    if (this.stepForwardDisabled) {
      return;
    }

    this.clearLastEndDateForCurrentZoomLevel();

    const rrdOptions = this.convertTimeSpan(
      this.currentZoomLevel,
      ReportStepDirection.Forward,
      this.currentEndDate,
    );
    this.currentStartDate = rrdOptions.start;
    this.currentEndDate = rrdOptions.end;

    const identifier = this.report().identifiers ? this.report().identifiers[0] : undefined;
    this.fetchReport$.next({ rrdOptions, identifier, report: this.report() });
  }

  getDateFromString(timestamp: string): Date {
    return this.localeService.getDateFromString(timestamp, this.timezone);
  }

  // Convert timespan to start/end options
  private convertTimeSpan(
    timespan: ReportZoomLevel,
    direction = ReportStepDirection.Backward,
    currentDate?: number,
  ): TimeData {
    const duration = this.getTimespan(timespan);
    const now = new Date();
    let startDate: Date;
    let endDate: Date;

    if (direction === ReportStepDirection.Backward && !currentDate) {
      endDate = now;
    } else if (direction === ReportStepDirection.Backward && currentDate) {
      endDate = new Date(currentDate);
    } else if (direction === ReportStepDirection.Forward && currentDate) {
      startDate = new Date(currentDate);
    } else {
      throw new Error(
        'A current date parameter must be specified when stepping forward in time!\n direction specified was ' + direction,
      );
    }

    if (direction === ReportStepDirection.Backward) {
      startDate = sub(endDate, duration);
    } else if (direction === ReportStepDirection.Forward) {
      endDate = add(startDate, duration);
    }

    // if endDate is in the future, reset with endDate to now
    if (endDate.getTime() >= now.getTime()) {
      endDate = now;
      startDate = sub(endDate, duration);
      this.stepForwardDisabled = true;
    } else {
      this.stepForwardDisabled = false;
    }

    if (startDate.getFullYear() <= 1999) {
      this.stepBackDisabled = true;
    } else {
      this.stepBackDisabled = false;
    }

    return {
      start: startDate.getTime(),
      end: endDate.getTime(),
      step: '10',
    };
  }

  private getTimespan(zoomLevel: ReportZoomLevel): Record<string, number> {
    let durationUnit: keyof Duration;
    let value: number;

    switch (zoomLevel) {
      case ReportZoomLevel.HalfYear:
        durationUnit = 'months';
        value = 6;
        break;
      case ReportZoomLevel.Month:
        durationUnit = 'months';
        value = 1;
        break;
      case ReportZoomLevel.Week:
        durationUnit = 'days';
        value = 7;
        break;
      case ReportZoomLevel.Day:
        durationUnit = 'hours';
        value = 24;
        break;
      case ReportZoomLevel.Hour:
        durationUnit = 'minutes';
        value = 60;
        break;
    }
    return { [durationUnit]: value };
  }

  private fetchReportData(fetchParams: FetchReportParams): void {
    const { report, identifier, rrdOptions } = fetchParams;
    // Report options
    const params = identifier ? { name: report.name, identifier } : { name: report.name };

    // Time scale options
    const start = Math.floor(rrdOptions.start / 1000);
    const end = Math.floor(rrdOptions.end / 1000);
    const timeFrame = { start, end };

    this.reportsService.getNetData({
      report,
      params,
      timeFrame,
      truncate: this.stepForwardDisabled,
    }).pipe(
      skipWhile(() => this.document.hidden),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (event) => {
        this.data = formatData(cloneDeep(event));
        if (!hasChartData(this.data)) {
          // The chart that produced these hover values is gone.
          this.legendData = {} as LegendDataWithStackedTotalHtml;
        }
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.handleError(err);
        this.cdr.markForCheck();
      },
    });
  }

  handleError(err: unknown): void {
    const apiError = extractApiErrorDetails(err);
    if (apiError?.error === (ReportingDatabaseError.FailedExport as number)) {
      this.report().errorConf = {
        type: EmptyType.Errors,
        title: this.translate.instant('Error getting chart data'),
        message: ignoreTranslation(apiError.reason),
      };
    }
  }

  private applyChanges(changes: IxSimpleChanges<this>): void {
    const rrdOptions = this.convertTimeSpan(this.currentZoomLevel);
    const identifier = changes.report.currentValue.identifiers ? changes.report.currentValue.identifiers[0] : undefined;
    this.fetchReport$.next({ rrdOptions, identifier, report: changes.report.currentValue });
  }

  private getHalfPeriodMilliseconds(): number {
    switch (this.currentZoomLevel) {
      case ReportZoomLevel.Hour:
        return (1 * oneHourMillis) / 2;
      case ReportZoomLevel.Day:
        return (1 * oneDayMillis) / 2;
      case ReportZoomLevel.Week:
        return (7 * oneDayMillis) / 2;
      case ReportZoomLevel.Month:
        return (30 * oneDayMillis) / 2;
      case ReportZoomLevel.HalfYear:
        return (365 * oneDayMillis) / 2;
      default:
        return 0;
    }
  }

  private initViewportChangeDetection(): void {
    // Simple window resize detection
    const win = this.document.defaultView || globalThis;
    this.resizeSubscription = fromEvent(win, 'resize')
      .pipe(
        debounceTime(100),
        filter(() => this.isReady),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.resizeChart();
      });
  }

  private resizeChart(): void {
    if (!this.lineChart()?.chart) return;

    // Wait a tick to ensure DOM is updated
    setTimeout(() => {
      // An empty range can remove the chart before this tick.
      this.lineChart()?.resize();
    }, 0);
  }
}
