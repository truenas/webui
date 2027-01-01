import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, Type, inject, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import {
  tnIconMarker,
  TnButtonComponent,
  TnCardComponent,
  TnCardFooterActionsDirective,
  TnCardHeaderDirective,
  TnCellDefDirective,
  TnEmptyComponent,
  TnIconComponent,
  TnRowActionsDefDirective,
  TnTableColumnDirective,
  TnTableComponent,
  TnTestIdDirective,
  TnTooltipDirective,
  type TnSortEvent,
} from '@truenas/ui-components';
import {
  catchError, EMPTY, Observable, filter, map, of, switchMap, tap,
} from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { Direction } from 'app/enums/direction.enum';
import { DisplayableState, JobState } from 'app/enums/job-state.enum';
import { Role } from 'app/enums/role.enum';
import { TaskState } from 'app/enums/task-state.enum';
import { BusyRows } from 'app/helpers/busy-rows.helper';
import { tapOnce } from 'app/helpers/operators/tap-once.operator';
import { Job } from 'app/interfaces/job.interface';
import { RsyncTaskUi, toRsyncTask } from 'app/interfaces/rsync-task.interface';
import { CardAlertBadgeComponent } from 'app/modules/alerts/components/card-alert-badge/card-alert-badge.component';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SidePanelForm } from 'app/modules/slide-ins/side-panel-form.directive';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { TablePagerShowMoreComponent } from 'app/modules/tn-table/components/table-pager-show-more/table-pager-show-more.component';
import { IconActionConfig } from 'app/modules/tn-table/interfaces/icon-action-config.interface';
import { convertStringToId } from 'app/modules/tn-table/utils';
import {
  TableActionsCellComponent,
} from 'app/modules/tn-table-cells/actions-cell/table-actions-cell.component';
import {
  TaskStateCellComponent,
} from 'app/modules/tn-table-cells/state-cell/task-state-cell.component';
import {
  TableToggleCellComponent,
} from 'app/modules/tn-table-cells/toggle-cell/table-toggle-cell.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { RsyncTaskFormComponent } from 'app/pages/data-protection/rsync-task/rsync-task-form/rsync-task-form.component';
import { JobTaskCardBase } from 'app/pages/data-protection/utils/job-task-card-base.directive';
import { splitPath } from 'app/pages/sharing/utils/path-title.utils';
import { createShareEnabledActions } from 'app/pages/sharing/utils/share-enabled-actions.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';

@Component({
  selector: 'ix-rsync-task-card',
  templateUrl: './rsync-task-card.component.html',
  styleUrls: ['./rsync-task-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnButtonComponent,
    TnCardComponent,
    TnCardFooterActionsDirective,
    TnCardHeaderDirective,
    RequiresRolesDirective,
    TnTestIdDirective,
    RouterLink,
    TnIconComponent,
    TnTooltipDirective,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective,
    TnRowActionsDefDirective,
    TablePagerShowMoreComponent,
    TranslateModule,
    AsyncPipe,
    TnEmptyComponent,
    CardAlertBadgeComponent,
    TableToggleCellComponent,
    TableActionsCellComponent,
    TaskStateCellComponent,
  ],
})
export class RsyncTaskCardComponent extends JobTaskCardBase<RsyncTaskUi> {
  private errorHandler = inject(ErrorHandlerService);
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private dialogService = inject(DialogService);
  private snackbar = inject(SnackbarService);
  protected emptyService = inject(EmptyService);
  private formPanel = inject(FormSidePanelService);

  protected readonly requiredRoles = [Role.SnapshotTaskWrite];
  protected readonly cardMenuPath = ['data-protection', 'rsync'];
  protected readonly displayedColumns = ['path', 'state', 'enabled'];
  protected readonly defaultSortProperty = 'path';
  // Mirrors the ascending default sort JobTaskCardBase gives the data provider, so the table shows it.
  protected readonly sortColumn = signal<string>(this.defaultSortProperty);
  protected readonly sortDirection = signal<TnSortEvent['direction']>('asc');
  protected readonly addTestId = 'rsync-task-add';
  /** Rows whose toggle is between the path conflict check and the end of the save. */
  protected readonly busyRows = new BusyRows<number>();
  protected readonly runMethod = 'rsynctask.run' as const;

  private readonly table = viewChild<TnTableComponent<RsyncTaskUi>>(TnTableComponent);
  protected readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);
  protected readonly splitPath = splitPath;

  private readonly rowActions: IconActionConfig<RsyncTaskUi>[] = [
    {
      iconName: tnIconMarker('pencil', 'mdi'),
      tooltip: this.translate.instant('Edit'),
      onClick: (row) => this.openForm(row),
    },
    {
      iconName: tnIconMarker('play-circle', 'mdi'),
      tooltip: this.translate.instant('Run job'),
      requiredRoles: this.requiredRoles,
      hidden: (row) => of(row.job?.state === JobState.Running),
      onClick: (row) => this.runNow(row),
    },
  ];

  private readonly deleteAction: IconActionConfig<RsyncTaskUi> = {
    iconName: tnIconMarker('delete', 'mdi'),
    tooltip: this.translate.instant('Delete'),
    requiredRoles: this.requiredRoles,
    onClick: (row) => this.doDelete(row),
  };

  private readonly enabledActions = createShareEnabledActions<RsyncTaskUi>({
    translate: this.translate,
    requiredRoles: this.requiredRoles,
    isUnavailable: (row) => this.busyRows.isBusy(row.id),
    unavailableReason: () => '',
    onToggle: (row) => this.onChangeEnabledState(row),
  });

  /** A card has no Enabled switch, so it offers Enable or Disable here instead. */
  protected readonly actions = computed(() => [
    ...this.rowActions,
    ...(this.isCardMode() ? this.enabledActions : []),
    this.deleteAction,
  ]);

  protected readonly uniqueRowTag = (row: RsyncTaskUi): string => (
    convertStringToId('card-rsync-task-' + row.path + '-' + row.remotehost)
  );

  protected ariaLabel(row: RsyncTaskUi): string {
    return [row.path, row.remotehost, this.translate.instant('Rsync Task')].join(' ');
  }

  protected queryTasks(): Observable<RsyncTaskUi[]> {
    return this.api.query('rsynctask.query').pipe(
      map((rsyncTasks) => this.transformRsyncTasks(rsyncTasks.map((task) => toRsyncTask(task) as RsyncTaskUi))),
    );
  }

  protected mergeJob(row: RsyncTaskUi, job: Job): RsyncTaskUi {
    return { ...row, job, state: { state: job.state } };
  }

  doDelete(row: RsyncTaskUi): void {
    this.dialogService.confirmDelete({
      title: this.translate.instant('Confirmation'),
      message: this.translate.instant('Delete Rsync Task <b>"{name}"</b>?', {
        name: `${row.remotehost || row.path} ${row.remotemodule ? '- ' + row.remotemodule : ''}`,
      }),
      call: () => this.api.call('rsynctask.delete', [row.id]),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.reload();
    });
  }

  protected onAdd(): void {
    this.openForm();
  }

  // RsyncTaskFormComponent structurally provides the host surface (closed/canSubmit/submit/
  // hasUnsavedChanges/requiredRoles) the panel reads; cast past the nominal base type.
  private readonly rsyncTaskForm = RsyncTaskFormComponent as unknown as Type<SidePanelForm>;

  openForm(row?: RsyncTaskUi): void {
    this.formPanel.open(this.rsyncTaskForm, {
      title: row ? this.translate.instant('Edit Rsync Task') : this.translate.instant('Add Rsync Task'),
      wide: true,
      inputs: { taskToEdit: row },
    }).onSuccess(() => this.reload(), this.destroyRef);
  }

  runNow(row: RsyncTaskUi): void {
    this.dialogService.confirm({
      title: this.translate.instant('Run Now'),
      message: this.translate.instant('Run «{name}» Rsync now?', {
        name: `${row.remotehost || row.path} ${row.remotemodule ? '- ' + row.remotemodule : ''}`,
      }),
      hideCheckbox: true,
    }).pipe(
      filter(Boolean),
      tap(() => this.updateRowStateAndJob(row, JobState.Running, row.job)),
      switchMap(() => this.api.job('rsynctask.run', [row.id])),
      tapOnce(() => this.snackbar.success(
        this.translate.instant('Rsync task «{name}» has started.', {
          name: `${row.remotehost || row.path} ${row.remotemodule ? '- ' + row.remotemodule : ''}`,
        }),
      )),
      catchError((error: unknown) => {
        this.reload();
        this.errorHandler.showErrorModal(error);
        return EMPTY;
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((job: Job) => {
      this.updateRowStateAndJob(row, job.state, job);
      this.jobs.reconcile(job, () => this.reload());
    });
  }

  private transformRsyncTasks(rsyncTasks: RsyncTaskUi[]): RsyncTaskUi[] {
    // A fresh row with a freshly derived `state`, so the pill never reads through to the
    // query response. `job` is deliberately carried over by reference rather than spread:
    // `{ ...null }` is `{}`, which is truthy, so a task that has never run would be read as
    // having a job and render its (undefined) state as "N/A" instead of "Pending".
    return rsyncTasks.map((rsyncTask: RsyncTaskUi) => ({
      ...rsyncTask,
      state: { state: this.getTaskState(rsyncTask) },
    }));
  }

  private getTaskState(task: RsyncTaskUi): DisplayableState {
    if (!task.job) {
      return task.locked ? TaskState.Locked : TaskState.Pending;
    }

    return task.job.state;
  }

  /** `toggle` is the table's switch, put back if the change does not go through; a card's menu has none. */
  protected onChangeEnabledState(rsyncTask: RsyncTaskUi, toggle?: TableToggleCellComponent): void {
    const enabled = !rsyncTask.enabled;
    let isSaved = false;
    // Only an enabled pull writes to its path; a push only reads it.
    this.pathConflicts.confirmConflictsWhen(
      enabled && rsyncTask.direction === Direction.Pull,
      () => this.api.call('rsynctask.path_compatibility_checks', [[rsyncTask.path]]),
    ).pipe(
      switchMap((options) => this.api.call('rsynctask.update', [rsyncTask.id, { enabled }, options])),
      this.busyRows.track(rsyncTask.id),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        isSaved = true;
        this.reload();
      },
      error: (error: unknown) => {
        toggle?.revert();
        this.errorHandler.showErrorModal(error);
      },
      complete: () => {
        // Declined to share the path with its other consumers.
        if (!isSaved) {
          toggle?.revert();
        }
      },
    });
  }

  private updateRowStateAndJob(row: RsyncTaskUi, state: JobState, job: Job | null): void {
    this.jobs.repaintRow(row.id, (task) => ({ ...task, state: { state }, job }));
  }
}
