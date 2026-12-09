import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnIconButtonComponent,
  TnMenuComponent,
  TnMenuItemComponent,
  TnMenuTriggerDirective,
  TnTableComponent,
} from '@truenas/ui-components';
import { Subscription } from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { RoleLockPipe } from 'app/directives/requires-roles/role-lock.pipe';
import { IconActionConfig } from 'app/modules/tn-table/interfaces/icon-action-config.interface';
import { stopRowActivationKeys } from 'app/modules/tn-table-cells/stop-row-activation-keys';

/**
 * tn-table action column built only on tn-* primitives. `mode = 'menu'` (default) renders one action
 * as an icon button and several behind a "⋮" menu; `mode = 'inline'` renders each as its own button,
 * except while the surrounding tn-table is in card mode: there three or more visible actions fold into
 * the "⋮" menu too, so they don't squeeze the card's title on a narrow screen. Visible means after
 * `hidden()`, so two visible actions stay inline. The library prefixes test ids with `button-` for both
 * the icon buttons and the menu items, matching the ids these replaced.
 */
@Component({
  selector: 'ix-table-actions-cell',
  templateUrl: './table-actions-cell.component.html',
  styleUrls: ['./table-actions-cell.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    TranslateModule,
    RoleLockPipe,
    RequiresRolesDirective,
    TnIconButtonComponent,
    TnMenuComponent,
    TnMenuItemComponent,
    TnMenuTriggerDirective,
  ],
})
export class TableActionsCellComponent<T = unknown> {
  private destroyRef = inject(DestroyRef);
  /** The table this cell renders in, if any; reached through the `tnRowActionsDef` template. */
  private table = inject(TnTableComponent, { optional: true });

  readonly actions = input.required<IconActionConfig<T>[]>();
  readonly row = input.required<T>();
  readonly uniqueRowTag = input.required<string>();
  readonly ariaLabel = input.required<string>();
  readonly mode = input<'menu' | 'inline'>('menu');

  protected readonly stopRowActivationKeys = stopRowActivationKeys;

  protected readonly visibleActions = signal<IconActionConfig<T>[]>([]);
  protected readonly showsInlineActions = computed(() => {
    const count = this.visibleActions().length;
    if (count === 1) {
      return true;
    }
    if (this.mode() !== 'inline') {
      return false;
    }
    return !(this.table?.isCardMode() && count >= 3);
  });

  /** Async `hidden()` subscriptions for the current effect run; torn down before each re-run. */
  private hiddenSubscriptions = new Subscription();

  constructor() {
    this.destroyRef.onDestroy(() => this.hiddenSubscriptions.unsubscribe());

    // Recompute visibility whenever the row or action list changes.
    effect(() => {
      const row = this.row();
      const actions = this.actions();

      // Drop the previous run's subscriptions so re-runs (row/actions changes)
      // neither leak nor let a stale async emission push into the reset list.
      this.hiddenSubscriptions.unsubscribe();
      this.hiddenSubscriptions = new Subscription();

      // Track visibility per index and project in declaration order, so an async
      // hidden() resolving out of order cannot reorder the rendered buttons.
      const visible = new Array<boolean>(actions.length).fill(false);
      const publish = (): void => {
        this.visibleActions.set(actions.filter((_, index) => visible[index]));
      };

      actions.forEach((action, index) => {
        if (!action.hidden) {
          visible[index] = true;
          return;
        }

        // `hidden` always resolves through an Observable (parity with the
        // `async` pipe in ix-cell-actions); an out-of-order emission re-publishes
        // against the index, so it cannot reorder the rendered buttons.
        this.hiddenSubscriptions.add(action.hidden(row).subscribe((shouldHide) => {
          visible[index] = !shouldHide;
          publish();
        }));
      });

      publish();
    });
  }

  protected getDisabledTooltip(action: IconActionConfig<T>): string {
    if (!action.disabledTooltip) {
      return '';
    }
    if (typeof action.disabledTooltip === 'function') {
      return action.disabledTooltip(this.row());
    }
    return action.disabledTooltip;
  }

  protected onActionClick(event: MouseEvent | null, action: IconActionConfig<T>): void {
    event?.stopPropagation();
    action.onClick(this.row());
  }

  /**
   * `tn-menu-item`'s `testId` input accepts a single string (unlike the array
   * `testId` on `tn-icon-button`), so join the segments into the semantic base
   * here. `tn-menu` composes the `button-` element-type prefix and kebab-
   * normalizes the result, matching the legacy `button-…-row-action` id.
   */
  protected menuItemTestId(action: IconActionConfig<T>): string {
    return [this.uniqueRowTag(), 'more-action', action.iconName, 'row-action'].join('-');
  }
}
