import {
  ChangeDetectionStrategy, Component, computed, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnBannerComponent, TnBannerType, TnProgressBarComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import {
  catchError, concatMap, map, Observable, of, Subject, switchMap, take, timer,
} from 'rxjs';
import { AlertClassName } from 'app/enums/alert-class-name.enum';
import { PoolInstance, toBootPoolInstance } from 'app/interfaces/pool.interface';
import { AlertSlice, selectAlerts } from 'app/modules/alerts/store/alert.selectors';
import { isBootPoolAlert } from 'app/modules/alerts/utils/boot-pool.utils';
import { FileSizePipe } from 'app/modules/pipes/file-size/file-size.pipe';
import { ApiService } from 'app/modules/websocket/api.service';

/** Most severe first, so the summary shows the highest level middleware has raised for the boot pool. */
const capacityAlertTypes: [AlertClassName, TnBannerType][] = [
  [AlertClassName.ZpoolCapacityCritical, 'error'],
  [AlertClassName.ZpoolCapacityWarning, 'warning'],
  [AlertClassName.ZpoolCapacityNotice, 'warning'],
];

/** ZFS can free a destroyed dataset's space a few seconds after the call returns, so a settling reload looks again. */
const settleDelayMs = 5000;

type BootPoolLoadResult = { state: PoolInstance } | { error: true };

/**
 * The boot pool's size, used and free space on System > Boot. The warning is middleware's own
 * `ZpoolCapacity*` alert for the boot pool, read from the alerts store, so it follows the
 * thresholds middleware uses rather than computing them here.
 */
@Component({
  selector: 'ix-boot-pool-usage',
  templateUrl: './boot-pool-usage.component.html',
  styleUrls: ['./boot-pool-usage.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnBannerComponent,
    TnProgressBarComponent,
    TnTestIdDirective,
    FileSizePipe,
    TranslateModule,
  ],
})
export class BootPoolUsageComponent {
  private api = inject(ApiService);
  private store$ = inject<Store<AlertSlice>>(Store);

  private readonly reload$ = new Subject<{ settle: boolean }>();

  protected readonly state = signal<PoolInstance | null>(null);
  protected readonly hasError = signal(false);

  /** Rounded down, as middleware rounds the percentage in its capacity alerts. */
  protected readonly usedPercent = computed(() => {
    const state = this.state();
    if (!state?.size) {
      return null;
    }
    return Math.floor((state.allocated / state.size) * 100);
  });

  private readonly alerts = toSignal(this.store$.select(selectAlerts), { initialValue: [] });

  protected readonly capacityWarning = computed((): TnBannerType | null => {
    const bootPoolAlerts = this.alerts().filter((alert) => isBootPoolAlert(alert.args));
    const match = capacityAlertTypes.find(([klass]) => bootPoolAlerts.some((alert) => alert.klass === klass));
    return match ? match[1] : null;
  });

  constructor() {
    this.reload$.pipe(
      switchMap(({ settle }) => (settle ? timer(0, settleDelayMs).pipe(take(2)) : of(0))),
      concatMap(() => this.loadState()),
      takeUntilDestroyed(),
    ).subscribe((result) => {
      if ('error' in result) {
        this.state.set(null);
        this.hasError.set(true);
        return;
      }
      this.hasError.set(false);
      this.state.set(result.state);
    });
    this.load();
  }

  /** Reloads the numbers. `settle` looks again a few seconds later, for after a boot environment is destroyed. */
  load({ settle = false } = {}): void {
    this.reload$.next({ settle });
  }

  private loadState(): Observable<BootPoolLoadResult> {
    return this.api.call('boot.get_state').pipe(
      map((state): BootPoolLoadResult => ({ state: toBootPoolInstance(state) })),
      catchError((error: unknown) => {
        console.error(error);
        return of<BootPoolLoadResult>({ error: true });
      }),
    );
  }
}
