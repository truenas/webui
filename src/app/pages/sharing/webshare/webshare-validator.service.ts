import { Injectable, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { of, Observable } from 'rxjs';
import { map, catchError } from 'rxjs/operators';
import { helptextSharingWebshare } from 'app/helptext/sharing/webshare/webshare';
import { WebShare } from 'app/interfaces/webshare-config.interface';
import { ApiService } from 'app/modules/websocket/api.service';

/** A WebShare form error, in the `{ kind, message }` shape a signal form rule returns. */
export interface WebShareFieldError {
  kind: string;
  message: string;
}

/**
 * The WebShare form's name and path checks. Each returns the field's error or `null`; the form's schema
 * calls them from `validate()` / `validateAsync()`.
 */
@Injectable()
export class WebShareValidatorService {
  private api = inject(ApiService);
  private translate = inject(TranslateService);

  /** The name is taken by another share. `excludeId` is the share being edited. */
  nameError(name: string, shares: WebShare[], excludeId: number | null = null): WebShareFieldError | null {
    if (!name) {
      return null;
    }

    const nameExists = this.otherShares(shares, excludeId).some((share) => share.name === name);
    if (nameExists) {
      return {
        kind: 'nameExists',
        message: this.translate.instant(helptextSharingWebshare.validation_errors.name_exists),
      };
    }

    return null;
  }

  /**
   * Requires a path under /mnt/ that is below a root dataset: `/mnt/pool/dataset` passes, while
   * `/mnt/pool`, `/mnt/pool/`, `/etc/passwd` and `/mnt/../etc` fail. Repeated slashes are normalized.
   */
  pathError(inputPath: string): WebShareFieldError | null {
    if (!inputPath) {
      return null;
    }

    // Normalize the path by resolving . and .. segments and removing trailing slashes
    // This prevents path traversal attacks and ensures consistent validation
    const normalizedPath = this.normalizePath(inputPath);

    // After normalization, check if path is still under /mnt/
    if (!normalizedPath.startsWith('/mnt/')) {
      return {
        kind: 'pathInvalid',
        message: this.translate.instant(helptextSharingWebshare.validation_errors.path_invalid),
      };
    }

    // A root dataset leaves one segment after '/mnt/'; empty segments from repeated slashes don't count,
    // so '/mnt/pool//dataset' is accepted.
    const pathParts = normalizedPath.substring(5).split('/').filter((part) => part.length > 0);
    if (pathParts.length === 1) {
      return {
        kind: 'rootDataset',
        message: this.translate.instant(helptextSharingWebshare.validation_errors.path_root_dataset),
      };
    }

    return null;
  }

  /**
   * Whether the path would nest with another share: inside one, or around one.
   * `excludeId` is the share being edited.
   */
  nestingError(newPath: string, shares: WebShare[], excludeId: number | null = null): WebShareFieldError | null {
    if (!newPath) {
      return null;
    }

    for (const share of this.otherShares(shares, excludeId)) {
      // Normalize existing path by removing trailing slashes
      const existingPath = share.path.replace(/\/+$/, '');

      // An exact match, or the new path inside an existing WebShare. Matching on `existingPath + '/'`
      // keeps /mnt/tank/foo from matching /mnt/tank/foobar.
      if (newPath === existingPath || newPath.startsWith(existingPath + '/')) {
        return {
          kind: 'pathNested',
          message: this.translate.instant(
            helptextSharingWebshare.validation_errors.path_nested,
            { name: share.name, path: existingPath },
          ),
        };
      }

      // An existing WebShare would be inside the new path
      if (existingPath.startsWith(newPath + '/')) {
        return {
          kind: 'pathContainsExisting',
          message: this.translate.instant(
            helptextSharingWebshare.validation_errors.path_contains_existing,
            { name: share.name, path: existingPath },
          ),
        };
      }
    }

    return null;
  }

  /** Asks the server whether the path exists. */
  checkPathExists(path: string): Observable<WebShareFieldError | null> {
    return this.api.call('filesystem.stat', [path]).pipe(
      map((): null => null),
      catchError(() => of({
        kind: 'pathNotFound',
        message: this.translate.instant(helptextSharingWebshare.validation_errors.path_not_found),
      })),
    );
  }

  /** The shares other than the one being edited (an explicit null check, so an id of 0 still counts). */
  private otherShares(shares: WebShare[], excludeId: number | null): WebShare[] {
    return excludeId !== null ? shares.filter((share) => share.id !== excludeId) : shares;
  }

  /**
   * Normalizes a path by resolving . and .. segments.
   * This prevents path traversal attacks like /mnt/../etc/passwd
   */
  private normalizePath(inputPath: string): string {
    // Remove trailing slashes
    const path = inputPath.replace(/\/+$/, '');

    // Split path into segments
    const segments = path.split('/');
    const normalized: string[] = [];

    for (const segment of segments) {
      if (segment === '' || segment === '.') {
        // Skip empty segments and current directory references
        continue;
      } else if (segment === '..') {
        // Go up one directory (remove last segment if possible)
        if (normalized.length > 0) {
          normalized.pop();
        }
      } else {
        // Regular directory name
        normalized.push(segment);
      }
    }

    // Reconstruct path (ensure it starts with /)
    return '/' + normalized.join('/');
  }
}
