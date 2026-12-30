import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import {
  from, Observable, switchMap, throwError,
} from 'rxjs';
import {
  catchError, map, take, tap,
} from 'rxjs/operators';
import { observeJob } from 'app/helpers/operators/observe-job.operator';
import { CoreDownloadResponse } from 'app/interfaces/core-download.interface';
import { selectJob } from 'app/modules/jobs/store/job.selectors';
import { ApiService } from 'app/modules/websocket/api.service';
import { AppState } from 'app/store';

interface CoreDownloadParams {
  method: string;
  arguments: unknown[];
  fileName: string;
  mimeType: string;
}

@Injectable({
  providedIn: 'root',
})
export class DownloadService {
  protected http = inject(HttpClient);
  private api = inject(ApiService);
  private store$ = inject<Store<AppState>>(Store);


  coreDownload(params: CoreDownloadParams): Observable<Blob> {
    return this.api.call('core.download', [params.method, params.arguments, params.fileName]).pipe(
      // Middleware types the pair as a plain list.
      map((response) => response as CoreDownloadResponse),
      switchMap(([jobId, url]) => {
        return this.store$.select(selectJob(jobId)).pipe(
          observeJob(),
          take(1),
          switchMap(() => {
            return this.downloadUrl(url, params.fileName, params.mimeType);
          }),
        );
      }),
    );
  }

  downloadText(contents: string, filename: string): void {
    const blob = new Blob([contents], { type: 'text/plain' });
    this.downloadBlob(blob, filename);
  }

  downloadBlob(blob: Blob, filename: string): void {
    const anchor = document.createElement('a');
    document.body.appendChild(anchor);
    anchor.download = filename;
    anchor.href = URL.createObjectURL(blob);
    anchor.onclick = () => {
      // revokeObjectURL needs a delay to work properly
      setTimeout(() => {
        URL.revokeObjectURL(anchor.href);
      }, 1500);
    };

    anchor.click();
    anchor.remove();
  }

  streamDownloadFile(url: string, filename: string, mimeType: string): Observable<Blob> {
    return this.http.post(url, '', { responseType: 'blob' }).pipe(
      map(
        (blob) => {
          return new Blob([blob], { type: mimeType });
        },
      ),
      catchError((error: unknown) => this.rethrowWithTextBody(error)),
    );
  }

  downloadUrl(url: string, filename: string, mimeType: string): Observable<Blob> {
    return this.streamDownloadFile(url, filename, mimeType).pipe(
      tap((blob) => this.downloadBlob(blob, filename)),
    );
  }

  /**
   * With `responseType: 'blob'` an error body arrives as a Blob too. When the job behind a download fails,
   * middleware answers 422 with the job's error as plain text, so read it for the error dialog to show.
   */
  private rethrowWithTextBody(error: unknown): Observable<never> {
    if (!(error instanceof HttpErrorResponse) || error.status !== 422 || !(error.error instanceof Blob)) {
      return throwError(() => error);
    }

    return from(error.error.text()).pipe(
      switchMap((body) => throwError(() => (body
        ? new HttpErrorResponse({
            error: body,
            headers: error.headers,
            status: error.status,
            url: error.url ?? undefined,
          })
        : error))),
    );
  }
}
