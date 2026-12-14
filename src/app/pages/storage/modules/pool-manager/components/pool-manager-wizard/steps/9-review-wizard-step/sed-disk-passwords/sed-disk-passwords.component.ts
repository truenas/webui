import {
  ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  applyEach, FieldTree, form, hidden, required, validate,
} from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnInputComponent, TnSelectComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { isEqual, sortBy } from 'lodash-es';
import {
  distinctUntilChanged, map, of, startWith, switchMap,
} from 'rxjs';
import { SedStatus } from 'app/enums/sed-status.enum';
import { helptextPoolCreation } from 'app/helptext/storage/volumes/pool-creation/pool-creation';
import { DetailsDisk } from 'app/interfaces/disk.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { FileSizePipe } from 'app/modules/pipes/file-size/file-size.pipe';
import { translateOptions } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { EncryptionType } from 'app/pages/storage/modules/pool-manager/enums/encryption-type.enum';
import { PoolManagerStore, SedDiskPasswordChange } from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';
import { topologyToDisks } from 'app/pages/storage/modules/pool-manager/utils/topology.utils';
import {
  SedPasswordSource,
} from 'app/pages/storage/modules/vdevs/components/sed-disk-password/sed-disk-password.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

/** One row per disk, matched to it by `identifier`. */
interface DiskPasswordModel {
  identifier: string;
  source: SedPasswordSource;
  password: string;
  passwordConfirm: string;
}

/**
 * Shows which password each uninitialized SED disk in the layout will be set up with, and lets the user
 * pick it per disk. The pool job uses a disk's stored password, else the global one, and takes no per-disk
 * choice, so the wizard applies the choice with `disk.update` first: an individual password is stored,
 * choosing the global one clears it. Needed changes go to {@link PoolManagerStore.setSedDiskPasswords}.
 */
@Component({
  selector: 'ix-sed-disk-passwords',
  templateUrl: './sed-disk-passwords.component.html',
  styleUrls: ['./sed-disk-passwords.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnTestIdDirective,
    TranslateModule,
    FileSizePipe,
  ],
})
export class SedDiskPasswordsComponent {
  private api = inject(ApiService);
  private store = inject(PoolManagerStore);
  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);

  protected readonly InputType = InputType;
  protected readonly SedPasswordSource = SedPasswordSource;
  protected readonly helptext = helptextPoolCreation;

  private readonly model = signal<DiskPasswordModel[]>([]);

  /** The password fields only count while they are shown. */
  protected readonly form = form(this.model, (path) => {
    applyEach(path, (row) => {
      for (const passwordPath of [row.password, row.passwordConfirm]) {
        hidden(passwordPath, { when: ({ valueOf }) => valueOf(row.source) !== SedPasswordSource.Individual });
        required(passwordPath);
      }
      validate(row.passwordConfirm, ({ value, valueOf }) => {
        return value() === valueOf(row.password)
          ? null
          : { kind: 'matchOther', message: this.translate.instant(T('Passwords do not match')) };
      });
    });
  });

  protected readonly sourceOptions = translateOptions(this.translate, [
    { label: helptextPoolCreation.sedDiskPasswordGlobal, value: SedPasswordSource.Global },
    { label: helptextPoolCreation.sedDiskPasswordIndividual, value: SedPasswordSource.Individual },
  ]);

  /** Disks the pool job will initialize, i.e. the uninitialized ones when the pool uses SED. */
  protected readonly disks = computed<DetailsDisk[]>(() => {
    if (this.store.encryptionType() !== EncryptionType.Sed) {
      return [];
    }
    const disks = topologyToDisks(this.store.topology())
      .filter((disk) => disk.sed_status === SedStatus.Uninitialized);
    return sortBy(disks, (disk) => disk.devname);
  });

  private readonly identifiers = computed<string[]>(
    () => this.disks().map((disk) => disk.identifier),
    { equal: isEqual },
  );

  /** Each disk's stored individual password (`''` for none), or `undefined` while loading. */
  protected readonly storedPasswords = toSignal(
    toObservable(this.identifiers).pipe(
      distinctUntilChanged(isEqual),
      switchMap((identifiers) => {
        if (!identifiers.length) {
          return of(new Map<string, string>());
        }
        return this.api.query(
          'disk.query',
          [['identifier', 'in', identifiers]],
          { extra: { passwords: true } },
        ).pipe(
          map((disks) => new Map(disks.map((disk) => [disk.identifier, String(disk.passwd || '')]))),
          // Leaves the choices unloaded, which keeps the pool from being created with unknown passwords.
          this.errorHandler.withErrorHandler(),
          startWith(undefined),
        );
      }),
    ),
    { initialValue: undefined },
  );

  constructor() {
    // One row per disk, defaulting to what the job would do anyway: the disk's own password if it has one.
    // Rows of disks still in the layout are kept as they are, with whatever the user entered.
    effect(() => {
      const stored = this.storedPasswords();
      const identifiers = this.identifiers();
      if (!stored) {
        return;
      }

      untracked(() => {
        const rows = this.model().filter((row) => identifiers.includes(row.identifier));
        const newRows = identifiers
          .filter((identifier) => !rows.some((row) => row.identifier === identifier))
          .map((identifier) => createDiskRow(identifier, stored.get(identifier) || ''));
        if (newRows.length || rows.length !== this.model().length) {
          this.model.set([...rows, ...newRows]);
        }
      });
    });

    effect(() => {
      this.store.setSedDiskPasswords({
        changes: this.changes(),
        isValid: this.isValid(),
      });
    });
  }

  /** The row of a disk, or `null` until its stored password has loaded. */
  protected rowFor(identifier: string): FieldTree<DiskPasswordModel> | null {
    const index = this.model().findIndex((row) => row.identifier === identifier);
    return index === -1 ? null : this.form[index];
  }

  protected isIndividual(row: FieldTree<DiskPasswordModel>): boolean {
    return row.source().value() === SedPasswordSource.Individual;
  }

  private readonly isValid = computed(() => {
    if (!this.disks().length) {
      return true;
    }
    const isLoaded = Boolean(this.storedPasswords())
      && this.identifiers().every((identifier) => this.model().some((row) => row.identifier === identifier));
    return isLoaded && this.form().valid();
  });

  private readonly changes = computed<SedDiskPasswordChange[]>(() => {
    const stored = this.storedPasswords();
    const rows = this.model();
    if (!stored) {
      return [];
    }

    return this.disks().flatMap((disk) => {
      const value = rows.find((row) => row.identifier === disk.identifier);
      if (!value) {
        return [];
      }
      const password = value.source === SedPasswordSource.Individual ? value.password : '';
      if (password === (stored.get(disk.identifier) || '')) {
        return [];
      }
      return [{ identifier: disk.identifier, name: disk.devname, password }];
    });
  });
}

function createDiskRow(identifier: string, storedPassword: string): DiskPasswordModel {
  return {
    identifier,
    source: storedPassword ? SedPasswordSource.Individual : SedPasswordSource.Global,
    password: storedPassword,
    passwordConfirm: storedPassword,
  };
}
