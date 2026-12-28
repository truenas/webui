import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SchemaPath, validate } from '@angular/forms/signals';
import { TranslateService } from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import { catchError, shareReplay } from 'rxjs/operators';
import { helptextVmWizard } from 'app/helptext/vm/vm-wizard/vm-wizard';
import { ApiService } from 'app/modules/websocket/api.service';

/** The three fields whose product the host caps, in a signal form. */
export interface CpuTopologyPaths {
  vcpus: SchemaPath<number | null>;
  cores: SchemaPath<number | null>;
  threads: SchemaPath<number | null>;
}

/**
 * Checks that vCPUs × cores × threads stays within `vm.maximum_supported_vcpus`, as a signal forms rule.
 */
@Injectable()
export class CpuValidatorService {
  private translate = inject(TranslateService);
  private api = inject(ApiService);

  private maximumCpus$: Observable<number>;

  /**
   * Flags each of the three fields while their product is over the host's maximum. Call it inside a `form()`
   * schema. Until the maximum loads (or if it fails to), the fields pass.
   */
  validateTopology(paths: CpuTopologyPaths): void {
    const maxVcpus = toSignal(this.getMaxVcpus().pipe(catchError(() => of(null))), { initialValue: null });
    const tooMany = (product: number): { kind: string; message: string } | null => {
      const max = maxVcpus();
      if (max === null || product <= max) {
        return null;
      }
      return {
        kind: 'invalidCpus',
        message: this.translate.instant(helptextVmWizard.vcpus_warning, { maxVcpus: max }),
      };
    };

    [paths.vcpus, paths.cores, paths.threads].forEach((path) => {
      validate(path, ({ valueOf }) => tooMany(valueOf(paths.vcpus) * valueOf(paths.cores) * valueOf(paths.threads)));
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
