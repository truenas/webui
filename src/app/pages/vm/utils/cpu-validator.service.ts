import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl, FormGroup, ValidationErrors,
} from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import {
  catchError, distinctUntilChanged, map, shareReplay,
} from 'rxjs/operators';
import { helptextVmWizard } from 'app/helptext/vm/vm-wizard/vm-wizard';
import { IxValidatorsService } from 'app/modules/forms/ix-forms/services/ix-validators.service';
import { ApiService } from 'app/modules/websocket/api.service';

type CpuTopologyControls = Record<'vcpus' | 'cores' | 'threads', AbstractControl<number | null>>;

/**
 * An async validator.
 * Expects `vcpus`, `cores` and `threads` fields to be present in parent form.
 * Also call {@link revalidateTogether}, because each field's error depends on the other two.
 */
@Injectable()
export class CpuValidatorService {
  private validators = inject(IxValidatorsService);
  private translate = inject(TranslateService);
  private api = inject(ApiService);

  private maximumCpus$: Observable<number>;

  createValidator(): (control: AbstractControl) => Observable<ValidationErrors | null> {
    const maximumCpus$ = this.getMaxVcpus();

    return (control: AbstractControl): Observable<ValidationErrors | null> => {
      return maximumCpus$.pipe(
        map((maxVcpus) => {
          const form = control.parent as FormGroup;
          const vcpus = form.controls.vcpus.value as number;
          const cores = form.controls.cores.value as number;
          const threads = form.controls.threads.value as number;

          const hasError = vcpus * cores * threads > maxVcpus;
          if (!hasError) {
            return null;
          }

          return this.validators.makeErrorMessage(
            'invalidCpus',
            this.translate.instant(helptextVmWizard.vcpus_warning, { maxVcpus }),
          );
        }),
        catchError(() => of(null)),
      );
    };
  }

  /**
   * Reruns the validator on the other two fields whenever one of `vcpus`, `cores` or `threads` changes,
   * so an error left on a field the user didn't touch clears once the product fits.
   */
  revalidateTogether(controls: CpuTopologyControls, destroyRef: DestroyRef): void {
    const all = [controls.vcpus, controls.cores, controls.threads];
    all.forEach((changed) => {
      changed.valueChanges.pipe(
        // A sibling's own revalidation re-emits its unchanged value: skip it, or the fields would loop.
        distinctUntilChanged(),
        takeUntilDestroyed(destroyRef),
      ).subscribe(() => {
        all.filter((control) => control !== changed).forEach((control) => control.updateValueAndValidity());
      });
    });
  }

  /**
   * Start loading maxVcpus immediately
   */
  getMaxVcpus(): Observable<number> {
    if (!this.maximumCpus$) {
      this.maximumCpus$ = this.api.call('vm.maximum_supported_vcpus').pipe(shareReplay({
        refCount: false,
        bufferSize: 1,
      }));
    }

    return this.maximumCpus$;
  }
}
