import { Injectable, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import {
  Observable, catchError, map, of,
} from 'rxjs';
import { ErrorReport } from 'app/interfaces/error-report.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorParserService } from 'app/services/errors/error-parser.service';

@Injectable({
  providedIn: 'root',
})
export class PoolWizardNameValidationService {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private errorParser = inject(ErrorParserService);

  private errorMessage = this.translate.instant('Invalid pool name (please refer to <a href="https://openzfs.github.io/openzfs-docs/man/8/zpool-create.8.html#DESCRIPTION" target="_blank">the documentation</a> for valid rules for pool name)');

  /**
   * The pool-name check for a signal form's `validateAsync`: the message the name gets, or `null` when
   * middleware accepts it.
   */
  checkName(name: string): Observable<string | null> {
    return this.api.call('pool.validate_name', [name]).pipe(
      map((isValid) => (isValid === true ? null : this.errorMessage)),
      catchError((error: unknown) => {
        const errorReports = this.errorParser.parseError(error) as ErrorReport;
        return of(errorReports?.message || this.translate.instant('Error validating pool name'));
      }),
    );
  }
}
