import { Injectable, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { v28_0_0 } from '@truenas/api-client';
import { escape, uniqBy } from 'lodash-es';
import {
  filter, map, Observable, of, switchMap,
} from 'rxjs';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TranslatedString } from 'app/modules/translate/translate.helper';

/** A share, task, app or container that uses a host path. */
export type PathConsumer = v28_0_0.FilesystemCompatibilityPathConsumer;

/** What a `*.path_compatibility_checks` call answers: each path it was asked about, and who conflicts on it. */
export type PathConflicts = Record<string, PathConsumer[]>;

/** The `options` argument of the `create`/`update` of every path consumer. */
export interface PathConflictOptions {
  force_path_conflicts: boolean;
}

/**
 * Warns before a share, task, app or container is pointed at a path another kind of consumer uses: an app or
 * container path shared over SMB or NFS, or written to by a cloud sync or rsync pull. Middleware refuses such a
 * write unless it is sent with `force_path_conflicts`, so the user has to accept the risk first.
 */
@Injectable({ providedIn: 'root' })
export class PathConflictsService {
  private dialog = inject(DialogService);
  private translate = inject(TranslateService);

  /**
   * Runs `check$` (the consumer's `path_compatibility_checks`) and, when it names a conflict, asks the user to
   * confirm. Emits the options to send with the write: `force_path_conflicts` is `true` only when the user accepted
   * the conflicts, so a conflict that appears after the check is still refused by middleware.
   * Completes without emitting when the user cancels.
   */
  confirmConflicts(check$: Observable<PathConflicts>): Observable<PathConflictOptions> {
    return check$.pipe(
      switchMap((conflicts) => {
        const conflicting = Object.entries(conflicts).filter(([, consumers]) => consumers.length > 0);
        if (!conflicting.length) {
          return of({ force_path_conflicts: false });
        }

        return this.dialog.confirm({
          title: this.translate.instant('Path Used Elsewhere'),
          message: this.buildMessage(conflicting),
          confirmationCheckboxText: this.translate.instant('I understand the risks'),
          buttonText: this.translate.instant('Continue Anyway'),
          buttonColor: 'warn',
        }).pipe(
          filter(Boolean),
          map(() => ({ force_path_conflicts: true })),
        );
      }),
    );
  }

  /**
   * {@link confirmConflicts} for a write that only sometimes makes its target a consumer of a path: a disabled share,
   * or a task that only reads its path, uses no path. Without `shouldCheck` nothing is asked.
   */
  confirmConflictsWhen(shouldCheck: boolean, check: () => Observable<PathConflicts>): Observable<PathConflictOptions> {
    return shouldCheck ? this.confirmConflicts(check()) : of({ force_path_conflicts: false });
  }

  /** The confirmation's HTML. Paths and names are user input, so they are escaped. */
  private buildMessage(conflicting: [string, PathConsumer[]][]): TranslatedString {
    const items = conflicting.map(([path, consumers]) => {
      // A container with two devices on the path, or a consumer named by several checks, is listed once.
      const users = uniqBy(consumers, (consumer) => `${consumer.service}:${consumer.id}:${consumer.path}`)
        .map((consumer) => this.describeConsumer(consumer, path))
        .join(', ');
      return `<li><b>${escape(path)}</b>: ${users}</li>`;
    });

    return [
      `<p>${this.translate.instant('The selected path is also used by:')}</p>`,
      `<ul>${items.join('')}</ul>`,
      `<p>${this.translate.instant(
        'Exposing the same data to another operating-system environment can cause inconsistent data, '
        + 'application failures, permission changes, or data corruption. Continue only if you are sure '
        + 'these services can safely share it.',
      )}</p>`,
    ].join('') as TranslatedString;
  }

  private describeConsumer(consumer: PathConsumer, checkedPath: string): string {
    let label = this.translate.instant('{type} «{name}»', {
      type: this.consumerType(consumer.service),
      name: escape(consumer.name),
    });
    if (consumer.path !== checkedPath) {
      label += ` (${escape(consumer.path)})`;
    }
    return label;
  }

  private consumerType(service: string): string {
    switch (service) {
      case 'sharing.smb':
        return this.translate.instant('SMB Share');
      case 'sharing.nfs':
        return this.translate.instant('NFS Share');
      case 'sharing.webshare':
        return this.translate.instant('WebShare');
      case 'sharing.s3':
        return this.translate.instant('S3 Bucket');
      case 'cloudsync':
        return this.translate.instant('Cloud Sync Task');
      case 'rsynctask':
        return this.translate.instant('Rsync Task');
      case 'app':
        return this.translate.instant('App');
      case 'container':
        return this.translate.instant('Container');
      default:
        return escape(service);
    }
  }
}
