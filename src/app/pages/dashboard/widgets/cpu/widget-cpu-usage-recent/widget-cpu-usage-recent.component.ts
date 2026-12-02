import { ChangeDetectionStrategy, Component, computed, input, signal, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { TnCardComponent, TnTestIdDirective } from '@truenas/ui-components';
import { ChartData, ChartOptions } from 'chart.js';
import { BaseChartDirective } from 'ng2-charts';
import { NgxSkeletonLoaderModule } from 'ngx-skeleton-loader';
import { map, tap } from 'rxjs';
import { oneMinuteMillis } from 'app/constants/time.constant';
import {
  formatMachineTime, formatMachineTimeWithZone, LocaleService,
} from 'app/modules/language/locale.service';
import { ThemeService } from 'app/modules/theme/theme.service';
import { WidgetResourcesService } from 'app/pages/dashboard/services/widget-resources.service';
import { WidgetComponent } from 'app/pages/dashboard/types/widget-component.interface';
import {
  SlotSize,
} from 'app/pages/dashboard/types/widget.interface';
import { cpuUsageRecentWidget } from 'app/pages/dashboard/widgets/cpu/widget-cpu-usage-recent/widget-cpu-usage-recent.definition';

@Component({
  selector: 'ix-widget-cpu-usage-recent',
  templateUrl: './widget-cpu-usage-recent.component.html',
  styleUrls: ['./widget-cpu-usage-recent.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnCardComponent,
    NgxSkeletonLoaderModule,
    BaseChartDirective,
    TranslateModule,
    TnTestIdDirective,
  ],
})
export class WidgetCpuUsageRecentComponent implements WidgetComponent {
  private theme = inject(ThemeService);
  private resources = inject(WidgetResourcesService);
  private translate = inject(TranslateService);
  private localeService = inject(LocaleService);

  size = input.required<SlotSize>();

  readonly name = cpuUsageRecentWidget.name;

  protected isLoading = computed(() => !this.chartData());

  protected cpuUsage = toSignal(this.resources.realtimeUpdates$.pipe(
    map((update) => update.fields.cpu),
    tap((realtimeUpdate) => {
      this.cachedCpuStats.update((cachedStats) => {
        return [...cachedStats, [realtimeUpdate.cpu.usage]].slice(-60);
      });
    }),
  ));

  protected initialCpuStats = computed(() => {
    return Array.from({ length: 60 }, () => ([0]));
  });

  protected cachedCpuStats = signal<number[][]>([]);
  protected cpuStats = computed(() => {
    const initialStats = this.initialCpuStats();
    const cachedStats = this.cachedCpuStats();
    return [...initialStats, ...cachedStats].slice(-60);
  });

  chartData = computed<ChartData<'line'>>(() => {
    const currentTheme = this.theme.currentTheme();
    const startDate = Date.now() - oneMinuteMillis;
    const values = this.cpuStats();
    const labels = values.map((_, index) => (startDate + (index * 1000)));

    return {
      datasets: [
        {
          label: this.translate.instant('Usage'),
          data: values.map((item, index) => ({ x: labels[index], y: item[0] })),
          borderColor: currentTheme.blue,
          backgroundColor: currentTheme.blue,
          pointBackgroundColor: currentTheme.blue,
          pointRadius: 0,
          tension: 0.2,
          fill: false,
        },

      ],
    };
  });

  chartOptions = computed<ChartOptions<'line'>>(() => {
    return {
      interaction: {
        intersect: false,
      },
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: false,
          align: 'end',
          labels: {
            boxPadding: 2,
            usePointStyle: true,
          },
        },
        tooltip: {
          callbacks: {
            title: (items) => formatMachineTimeWithZone(
              Number(items[0]?.parsed.x),
              `${this.localeService.dateFormat} ${this.localeService.timeFormat}`,
              this.localeService.timezone,
            ),
            label: (item) => `${item.parsed.y.toFixed(1)}%`,
          },
        },
      },
      animation: {
        duration: 0,
      },
      transitions: {
        active: {
          animation: {
            duration: 0,
          },
        },
      },
      scales: {
        x: {
          type: 'time',
          time: {
            unit: 'second',
          },
          ticks: {
            maxTicksLimit: 3,
            maxRotation: 0,
            callback: (value) => formatMachineTime(
              Number(value),
              this.localeService.timeFormat,
              this.localeService.timezone,
            ),
          },
        },
        y: {
          type: 'linear',
          max: 100,
          beginAtZero: true,
        },
      },
    };
  });
}
