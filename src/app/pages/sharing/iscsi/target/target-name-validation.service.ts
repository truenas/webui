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
export class TargetNameValidationService {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private errorParser = inject(ErrorParserService);

  private errors = [
    this.translate.instant('Target with this name already exists'),
    this.translate.instant('Only lowercase alphanumeric characters plus dot (.), dash (-), and colon (:) are allowed.'),
  ];

  /**
   * The target-name check for a signal form's `validateAsync`: the message the name gets, or `null` when
   * middleware accepts it.
   */
  checkName(name: string): Observable<string | null> {
    return this.api.call('iscsi.target.validate_name', [name]).pipe(
      map((responseError: string | null) => {
        return responseError === null ? null : this.getError(responseError) || responseError;
      }),
      catchError((error: unknown) => {
        const errorReports = this.errorParser.parseError(error) as ErrorReport;
        return of(errorReports?.message || this.translate.instant('Error validating target name'));
      }),
    );
  }

  private getError(errorValue: string): string {
    return this.errors.find((error) => error === errorValue) || '';
  }
}
