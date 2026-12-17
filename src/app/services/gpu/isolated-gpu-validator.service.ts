import { Injectable, inject } from '@angular/core';
import {
  AbstractControl, ValidationErrors,
} from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';
import { Observable, of, switchMap } from 'rxjs';
import { map } from 'rxjs/operators';
import { IxValidatorsService } from 'app/modules/forms/ix-forms/services/ix-validators.service';
import { GpuService } from 'app/services/gpu/gpu.service';

@Injectable({
  providedIn: 'root',
})
export class IsolatedGpuValidatorService {
  private translate = inject(TranslateService);
  private gpuService = inject(GpuService);
  private validatorsService = inject(IxValidatorsService);


  validateGpu = (control: AbstractControl): Observable<ValidationErrors | null> => {
    return this.selectionError((control.value || []) as string[]).pipe(
      map((message) => (message ? this.validatorsService.makeErrorMessage('gpus', message) : null)),
    );
  };

  /**
   * Why `selectedGpus` cannot all be isolated, or `null` when they can: the host must keep at least one GPU.
   * The message is plain text, as tn-form-field renders it (not HTML).
   */
  selectionError(selectedGpus: string[]): Observable<string | null> {
    return this.gpuService.getAllGpus().pipe(
      switchMap((allGpus) => {
        if (!selectedGpus.length || selectedGpus.length < allGpus.length) {
          return of(null);
        }

        return this.makeErrorMessage();
      }),
    );
  }

  private makeErrorMessage(): Observable<string> {
    return this.gpuService.getIsolatedGpus().pipe(
      map((isolatedGpus) => {
        const messageParts = [
          this.translate.instant('At least 1 GPU is required by the host for its functions.'),
        ];

        if (isolatedGpus.length) {
          messageParts.push(this.translate.instant(
            'Currently isolated GPU(s): {gpus}.',
            { gpus: isolatedGpus.map((gpu) => gpu.description).join(', ') },
          ));
        }

        messageParts.push(this.translate.instant('With your selection, no GPU is available for the host to consume.'));
        return messageParts.join(' ');
      }),
    );
  }
}
