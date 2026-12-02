import { ChangeDetectionStrategy, Component, computed, input, signal, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TinyColor } from '@ctrl/tinycolor';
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
import { WidgetResourcesService } from 'app/pages/dashboard/services/widget-resources.service';
import { WidgetComponent } from 'app/pages/dashboard/types/widget-component.interface';
import {
  SlotSize,
} from 'app/pages/dashboard/types/widget.interface';
import { cpuTemperatureRecentWidget } from 'app/pages/dashboard/widgets/cpu/widget-cpu-temperature-recent/widget-cpu-temp-recent.definition';

@Component({
  selector: 'ix-widget-cpu-temp-recent',
  templateUrl: './widget-cpu-temp-recent.component.html',
  styleUrls: ['./widget-cpu-temp-recent.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnCardComponent,
    NgxSkeletonLoaderModule,
    BaseChartDirective,
    TranslateModule,
    TnTestIdDirective,
  ],
})
export class WidgetCpuTempRecentComponent implements WidgetComponent {
  private resources = inject(WidgetResourcesService);
  private translate = inject(TranslateService);
  private localeService = inject(LocaleService);

  size = input.required<SlotSize>();

  readonly name = cpuTemperatureRecentWidget.name;

  protected isLoading = computed(() => !this.chartData());

  protected cpuRecentTemperature = toSignal(this.resources.realtimeUpdates$.pipe(
    map((update) => update.fields.cpu),
    tap((realtimeUpdate) => {
      this.cachedTemperatureStats.update((cachedStats) => {
        return [...cachedStats, [realtimeUpdate.cpu.temp]].slice(-60);
      });
    }),
  ));

  protected initialCpuStats = computed(() => {
    return Array.from({ length: 60 }, () => ([0]));
  });

  protected cachedTemperatureStats = signal<number[][]>([]);
  protected cpuStats = computed(() => {
    const initialStats = this.initialCpuStats();
    const cachedStats = this.cachedTemperatureStats();
    return [...initialStats, ...cachedStats].slice(-60);
  });

  chartData = computed<ChartData<'line'>>(() => {
    const startDate = Date.now() - oneMinuteMillis;
    const values = this.cpuStats();
    const labels = values.map((_, index) => (startDate + (index * 1000)));
    const color = new TinyColor('#C006C7').setAlpha(0.85).toHex8String();

    return {
      datasets: [
        {
          label: this.translate.instant('Usage'),
          data: values.map((item, index) => ({ x: labels[index], y: item[0] })),
          borderColor: color,
          backgroundColor: color,
          pointBackgroundColor: color,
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
            label: (item) => `${item.parsed.y.toFixed(1)} °C`,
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
