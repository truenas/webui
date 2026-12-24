import { Injectable, inject } from '@angular/core';
import { CallParams } from '@truenas/api-client';
import {
  map, Observable, shareReplay, BehaviorSubject, ReplaySubject, Subject,
} from 'rxjs';
import { ReportingGraphName } from 'app/enums/reporting.enum';
import { Option } from 'app/interfaces/option.interface';
import { ReportingGraph } from 'app/interfaces/reporting-graph.interface';
import { ReportingData } from 'app/interfaces/reporting.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ReportTab, reportTypeLabels, ReportType } from 'app/pages/reports-dashboard/interfaces/report-tab.interface';
import { LegendDataWithStackedTotalHtml, Report } from 'app/pages/reports-dashboard/interfaces/report.interface';
import { convertAggregations, optimizeLegend } from 'app/pages/reports-dashboard/utils/report.utils';

type GraphIdentifier = CallParams<WebUiApiDirectory, 'reporting.netdata_get_data'>[0][number];

@Injectable({
  providedIn: 'root',
})
export class ReportsService {
  private api = inject(ApiService);

  /**
   * Replays only once `reporting.netdata_graphs` has answered. Emitting an empty list first made the
   * Category select render its tabs before it knew about UPS, then insert UPS under the user's pointer.
   */
  private reportingGraphs$ = new ReplaySubject<ReportingGraph[]>(1);
  private diskMetrics$ = new BehaviorSubject<Option[]>([]);
  private hasUps = false;
  private hasDiskTemperature = false;

  private legendEventEmitter$ = new Subject<LegendDataWithStackedTotalHtml>();
  readonly legendEventEmitterObs$ = this.legendEventEmitter$.asObservable();

  constructor() {
    this.api.query('reporting.netdata_graphs').pipe(
      // Middleware leaves `name` an open string; the UI reads it through `ReportingGraphName`.
      map((graphs) => graphs as ReportingGraph[]),
    ).subscribe((reportingGraphs) => {
      this.hasUps = reportingGraphs.some((graph) => graph.name.startsWith('ups'));
      this.reportingGraphs$.next(reportingGraphs);
    });

    this.api.call('disk.temperatures').subscribe((values) => {
      this.hasDiskTemperature = Boolean(Object.values(values).filter(Boolean).length);
    });
  }

  emitLegendEvent(data: LegendDataWithStackedTotalHtml): void {
    this.legendEventEmitter$.next(data);
  }

  getNetData(
    queryData: {
      report: Report;
      params: { name: string; identifier?: string };
      timeFrame: { start: number; end: number };
      truncate: boolean;
    },
  ): Observable<ReportingData> {
    // The names come from `reporting.netdata_graphs`, so they are ones middleware accepts, even
    // though `ReportingGraphName` also lists retired graphs.
    const graph = queryData.params as GraphIdentifier;
    return this.api.call('reporting.netdata_get_data', [[graph], queryData.timeFrame]).pipe(
      // Middleware types the samples as `unknown[]`; they are rows of numbers.
      map((reportingData) => reportingData[0] as unknown as ReportingData),
      map((reportingData) => {
        // Deep clone the object to avoid modifying read-only properties
        const clonedData = {
          ...reportingData,
          aggregations: reportingData.aggregations
            ? {
                min: Array.isArray(reportingData.aggregations.min)
                  ? [...reportingData.aggregations.min]
                  : reportingData.aggregations.min,
                mean: Array.isArray(reportingData.aggregations.mean)
                  ? [...reportingData.aggregations.mean]
                  : reportingData.aggregations.mean,
                max: Array.isArray(reportingData.aggregations.max)
                  ? [...reportingData.aggregations.max]
                  : reportingData.aggregations.max,
              }
            : undefined,
        };
        if (queryData.truncate && clonedData.data) {
          clonedData.data = this.truncateData(clonedData.data as number[][]);
        }
        return clonedData;
      }),
      map((reportingData) => optimizeLegend(reportingData)),
      map((reportingData) => convertAggregations(reportingData, queryData.report.vertical_label || '')),
    ) as Observable<ReportingData>;
  }

  truncateData(data: number[][]): number[][] {
    // A range with no samples comes back as `[]`. The loop below reads the last row before checking the length.
    if (!data.length) {
      return data;
    }

    let finished = false;
    let index = data.length - 1;
    do {
      // True only when all the values are null
      const isEmpty = !data[index].reduce((acc, i) => {
        // Treat zero as a value
        const value = i !== null ? 1 : i;
        return acc + value;
      });

      if (isEmpty) {
        data.splice(index, 1);
      } else {
        finished = true;
      }
      index--;
    } while (!finished && data.length > 0);

    return data;
  }

  getReportTabs(): ReportTab[] {
    return Array.from(reportTypeLabels)
      .filter(([value]) => {
        if (value === ReportType.Ups && !this.hasUps) {
          return false;
        }

        return true;
      })
      .map(([value, label]) => {
        return { value, label } as ReportTab;
      });
  }

  getDiskDevices(): Observable<Option[]> {
    return this.api.query('disk.query').pipe(
      map((disks) => {
        return disks
          .filter((disk) => !disk.devname.includes('multipath'))
          .map((disk) => {
            return { label: disk.devname, value: disk.devname };
          })
          .sort((a, b) => a.label.localeCompare(b.label));
      }),
      shareReplay({ refCount: true, bufferSize: 1 }),
    );
  }

  getReportGraphs(): Observable<ReportingGraph[]> {
    return this.reportingGraphs$.asObservable();
  }

  setDiskMetrics(options: Option[]): void {
    this.diskMetrics$.next(options);
  }

  getDiskMetrics(): Observable<Option[]> {
    return this.diskMetrics$.asObservable().pipe(
      map((options) => {
        if (!this.hasDiskTemperature) {
          return options.filter((option) => option.value !== ReportingGraphName.DiskTemp);
        }

        return options;
      }),
    );
  }
}
