import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, effect, inject, Injector, OnInit, output, signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { form, FormRoot } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TnButtonComponent, TnSelectComponent, TnSlideToggleComponent } from '@truenas/ui-components';
import { BehaviorSubject, take } from 'rxjs';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { SelectOption } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { reportingGlobalControlsElements } from 'app/pages/reports-dashboard/components/reports-global-controls/reports-global-controls.elements';
import { ReportTab, ReportType } from 'app/pages/reports-dashboard/interfaces/report-tab.interface';
import { ReportsService } from 'app/pages/reports-dashboard/reports.service';
import { AppState } from 'app/store';
import { autoRefreshReportsToggled } from 'app/store/preferences/preferences.actions';
import { waitForPreferences } from 'app/store/preferences/preferences.selectors';

/**
 * these were the only supported report types before migration and were
 * hard-coded into the HTML template.
 */
const supportedReportTypes = [
  ReportType.Cpu,
  ReportType.Disk,
  ReportType.Memory,
  ReportType.Network,
  ReportType.System,
  ReportType.Ups,
  ReportType.Zfs,
];

const diskOptionsDebounceMs = 300;

@Component({
  selector: 'ix-reports-global-controls',
  templateUrl: './reports-global-controls.component.html',
  styleUrls: ['./reports-global-controls.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    FormRoot,
    TnButtonComponent,
    TnSelectComponent,
    TnSlideToggleComponent,
    RouterLink,
    UiSearchDirective,
    TranslateModule,
  ],
})
export class ReportsGlobalControlsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private store$ = inject<Store<AppState>>(Store);
  private reportsService = inject(ReportsService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);
  private translate = inject(TranslateService);

  readonly diskOptionsChanged = output<{ devices: string[]; metrics: string[] }>();

  private readonly model = signal({
    autoRefresh: false,
    devices: [] as string[],
    metrics: [] as string[],
    tab: null as ReportType | null,
  });

  protected readonly form = form(this.model);

  protected tabOptions$ = new BehaviorSubject<SelectOption<ReportType>[]>([]);

  protected activeTab: ReportTab | undefined;
  protected allTabs: ReportTab[] = [];
  private diskDevices$ = this.reportsService.getDiskDevices();
  private diskMetrics$ = this.reportsService.getDiskMetrics();
  protected diskDevices = toSignal(this.diskDevices$, { initialValue: [] });
  protected diskMetrics = toSignal(this.diskMetrics$, { initialValue: [] });
  protected tabOptions = toSignal(this.tabOptions$, { initialValue: [] });

  protected readonly ReportType = ReportType;
  protected readonly searchableElements = reportingGlobalControlsElements;

  ngOnInit(): void {
    this.setupTabs();
    this.setAutoRefreshControl();
    this.setupDisksTab();
  }

  private setupTabs(): void {
    // The tab is known from the route before `reporting.netdata_graphs` answers, so the Disk pickers are
    // set up on entry. The Category options wait for the graphs: only then is it known whether UPS is
    // among them, and adding it later would shift the list under the pointer.
    this.updateTabs();

    this.reportsService.getReportGraphs()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.updateTabs();

        /**
         * set `tabOptions$` by filtering on `supportedReportTypes` - unsupported report
         * types should be excluded from the list since they'll just navigate the user to the
         * dashboard.
         */
        this.tabOptions$.next(
          this.allTabs
            .filter((tab) => supportedReportTypes.includes(tab.value))
            .map((tab) => ({ label: this.translate.instant(tab.label), value: tab.value })),
        );
        this.form.tab().value.set(this.activeTab?.value ?? null);
        this.cdr.markForCheck();
      });
  }

  protected onTabSelected(tab: ReportType | null): void {
    if (tab) {
      this.router.navigate(['/reportsdashboard', tab]);
    }
  }

  protected onAutoRefreshToggled(): void {
    this.store$.dispatch(autoRefreshReportsToggled());
  }

  private updateTabs(): void {
    this.allTabs = this.reportsService.getReportTabs();
    this.activeTab = this.allTabs.find((tab) => {
      return tab.value === (this.route.routeConfig?.path as ReportType);
    });
  }

  private setupDisksTab(): void {
    if (this.activeTab?.value !== ReportType.Disk) {
      return;
    }
    effect((onCleanup) => {
      const options = { devices: this.form.devices().value(), metrics: this.form.metrics().value() };
      const timer = setTimeout(() => this.diskOptionsChanged.emit(options), diskOptionsDebounceMs);
      onCleanup(() => clearTimeout(timer));
    }, { injector: this.injector });
    this.diskDevices$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((disks) => {
      const disksNames = this.route.snapshot.queryParams.disks as string[] | string;
      let devices: string[];
      if (disksNames) {
        devices = Array.isArray(disksNames) ? disksNames : [disksNames];
      } else {
        devices = disks.map((device) => String(device.value));
      }
      this.form.devices().value.set(devices);
    });
    this.diskMetrics$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((metrics) => {
      this.form.metrics().value.set(metrics.map((metric) => String(metric.value)));
    });
  }

  private setAutoRefreshControl(): void {
    this.store$.pipe(
      waitForPreferences,
      take(1),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((preferences) => {
      this.form.autoRefresh().value.set(Boolean(preferences.autoRefreshReports));
    });
  }
}
