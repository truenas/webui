import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { GpuPciChoices } from 'app/interfaces/gpu-pci-choice.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { GpuService } from 'app/services/gpu/gpu.service';

@Injectable({ providedIn: 'root' })
export class CriticalGpuPreventionService {
  private gpuService = inject(GpuService);
  private dialog = inject(DialogService);
  private translate = inject(TranslateService);


  setupCriticalGpuPrevention(
    control: AbstractControl<string[]>,
    destroyRef: DestroyRef,
    dialogTitle: string,
    defaultMessage: string,
    gpuPciChoices$?: Observable<GpuPciChoices>,
  ): Map<string, string> {
    const criticalGpus = this.loadCriticalGpus(destroyRef, gpuPciChoices$);

    // Prevent selection of critical GPUs
    control.valueChanges
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe((selectedIds) => {
        const allowedIds = this.rejectCriticalGpus(selectedIds, criticalGpus, dialogTitle, defaultMessage);
        if (allowedIds) {
          control.setValue(allowedIds, { emitEvent: false });
        }
      });

    return criticalGpus;
  }

  /**
   * The system-critical GPUs, `pci_slot` to `critical_reason`. The map is filled in once the choices answer, so
   * read it when the user selects, not right away.
   */
  loadCriticalGpus(destroyRef: DestroyRef, gpuPciChoices$?: Observable<GpuPciChoices>): Map<string, string> {
    const criticalGpus = new Map<string, string>();

    // Use provided observable or fetch from service
    const choices$ = gpuPciChoices$ || this.gpuService.getRawGpuPciChoices();

    choices$.pipe(
      takeUntilDestroyed(destroyRef),
    ).subscribe((choices) => {
      criticalGpus.clear();
      Object.entries(choices).forEach(([, choice]) => {
        if (choice.uses_system_critical_devices) {
          criticalGpus.set(choice.pci_slot, choice.critical_reason || '');
        }
      });
    });

    return criticalGpus;
  }

  /**
   * Checks a selection the user made. When it holds a critical GPU, explains why that GPU cannot be isolated and
   * returns the selection without the critical ones; otherwise returns `null`, as there is nothing to change.
   */
  rejectCriticalGpus(
    selectedIds: string[] | null,
    criticalGpus: Map<string, string>,
    dialogTitle: string,
    defaultMessage: string,
  ): string[] | null {
    if (!selectedIds || selectedIds.length === 0) {
      return null;
    }

    const criticalSelectedIds = selectedIds.filter((id) => criticalGpus.has(id));
    if (criticalSelectedIds.length === 0) {
      return null;
    }

    // Show error with the critical reason
    const criticalReason = criticalGpus.get(criticalSelectedIds[0]);
    const infoBlurb = this.translate.instant('In order to isolate a GPU, the device cannot share memory management with other devices.');
    const message = criticalReason || this.translate.instant(defaultMessage);
    this.dialog.error({
      title: this.translate.instant(dialogTitle),
      message: `${message}<br><br><i>${infoBlurb}</i>`,
    });

    return selectedIds.filter((id) => !criticalGpus.has(id));
  }
}
