import {
  ChangeDetectionStrategy, Component, computed, effect, inject, input, signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  form, hidden, required, validate,
} from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnBannerComponent, TnFormFieldComponent, TnInputComponent, TnRadioGroupComponent, TnRadioOption,
} from '@truenas/ui-components';
import {
  combineLatest, map, Observable, of, switchMap,
} from 'rxjs';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { SedStatus } from 'app/enums/sed-status.enum';
import { helptextVolumeStatus } from 'app/helptext/storage/volumes/volume-status';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { translateOptions } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { EntitlementsService } from 'app/services/entitlements.service';

export enum SedPasswordSource {
  Global = 'global',
  Individual = 'individual',
}

/** The disk the host has picked, as far as SED setup is concerned. */
interface SedDiskState {
  name: string;
  status: SedStatus.Uninitialized | SedStatus.Locked;
}

interface SedDiskPasswordModel {
  source: SedPasswordSource;
  password: string;
  passwordConfirm: string;
}

/**
 * Lets the user pick the password a SED disk is set up or unlocked with when `pool.attach` or
 * `pool.replace` adds it. Those jobs only ever use the global SED password, so for an individual one
 * {@link prepareDisk} runs `disk.setup_sed` / `disk.unlock_sed` first, which also stores it as the
 * disk's password; the job then finds the disk unlocked. Choosing the global password changes nothing.
 */
@Component({
  selector: 'ix-sed-disk-password',
  templateUrl: './sed-disk-password.component.html',
  styleUrls: ['./sed-disk-password.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnBannerComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnRadioGroupComponent,
    TranslateModule,
  ],
})
export class SedDiskPasswordComponent {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private entitlements = inject(EntitlementsService);

  readonly poolId = input.required<number>();
  /** The value of the host's disk picker, or empty while nothing is picked. */
  readonly disk = input<string | null>(null);
  /** Which disk field the host's picker reports (`ix-unused-disk-select`'s `valueField`). */
  readonly diskField = input<'name' | 'identifier'>('name');
  /** Set by a host that retries after the job failed: the password is on the disk and can't change. */
  readonly passwordApplied = input(false);

  protected readonly InputType = InputType;
  protected readonly SedStatus = SedStatus;
  protected readonly helptext = helptextVolumeStatus.sedDiskPassword;

  private readonly model = signal<SedDiskPasswordModel>({
    source: SedPasswordSource.Global,
    password: '',
    passwordConfirm: '',
  });

  /**
   * The password fields only count while they are shown. Confirmation is asked for when a new password
   * is being written to the disk, not when an existing one unlocks it.
   */
  protected readonly form = form(this.model, (path) => {
    hidden(path.password, { when: () => !this.appliesPassword() });
    required(path.password);

    hidden(path.passwordConfirm, {
      when: () => !this.appliesPassword() || this.sedDisk()?.status !== SedStatus.Uninitialized,
    });
    required(path.passwordConfirm);
    validate(path.passwordConfirm, ({ value, valueOf }) => {
      return !value() || value() === valueOf(path.password)
        ? null
        : { kind: 'matchOther', message: this.translate.instant('Passwords do not match') };
    });
  });

  /** `undefined` until middleware answers, so the choice is not made for the user while loading. */
  private readonly isGlobalPasswordSet = toSignal(this.api.call('system.advanced.sed_global_password_is_set'));

  private readonly isPoolAllSed = toSignal(
    toObservable(this.poolId).pipe(
      switchMap((poolId) => this.api.query('pool.query', [['id', '=', poolId]], { select: ['all_sed'] })),
      map(([pool]) => Boolean(pool?.all_sed)),
    ),
    { initialValue: false },
  );

  private readonly pickedDisk = toSignal(
    combineLatest([
      toObservable(this.disk),
      toObservable(this.diskField),
      this.entitlements.entitled$(EntitlementFeature.Sed),
    ]).pipe(
      switchMap(([disk, field, isEntitled]) => {
        if (!disk || !isEntitled) {
          return of(null);
        }
        return this.api.query('disk.query', [[field, '=', disk]], { extra: { sed_status: true } }).pipe(
          map(([found]) => (found?.sed ? { name: found.name, status: found.sed_status as SedStatus } : null)),
        );
      }),
    ),
    { initialValue: null },
  );

  /**
   * The disk this section applies to, or `null` when the job needs no help with it: a locked disk
   * always has to be unlocked, while an uninitialized one is only set up for an all-SED pool —
   * anywhere else it joins as a plain disk.
   */
  protected readonly sedDisk = computed<SedDiskState | null>(() => {
    const disk = this.pickedDisk();
    if (disk?.status === SedStatus.Locked) {
      return { name: disk.name, status: SedStatus.Locked };
    }
    if (disk?.status === SedStatus.Uninitialized && this.isPoolAllSed()) {
      return { name: disk.name, status: SedStatus.Uninitialized };
    }
    return null;
  });

  protected readonly sourceOptions = computed<TnRadioOption<SedPasswordSource>[]>(() => {
    const isGlobalMissing = this.isGlobalPasswordSet() === false;
    const globalLabel = isGlobalMissing ? T('Global SED password (not set)') : T('Global SED password');
    return translateOptions(this.translate, [
      { label: globalLabel, value: SedPasswordSource.Global, disabled: isGlobalMissing },
      { label: T('Individual password for this disk'), value: SedPasswordSource.Individual },
    ]);
  });

  protected readonly isIndividual = computed(() => this.model().source === SedPasswordSource.Individual);

  /** Whether {@link prepareDisk} will set up or unlock the disk, rather than leave it to the job. */
  readonly appliesPassword = computed(() => {
    return Boolean(this.sedDisk()) && this.isIndividual() && !this.passwordApplied();
  });

  /** Whether the host may submit: nothing is asked of the user, or what is asked is filled in. */
  readonly isValid = computed(() => !this.sedDisk() || this.passwordApplied() || !this.form().invalid());

  constructor() {
    // Without a global password the individual one is the only way the disk can be prepared.
    effect(() => {
      if (this.isGlobalPasswordSet() === false) {
        this.model.update((model) => ({ ...model, source: SedPasswordSource.Individual }));
      }
    });
  }

  /**
   * Applies an individual password to the picked disk, so the host's job finds it ready. Emits
   * once and completes; emits straight away when there is nothing to apply.
   */
  prepareDisk(): Observable<unknown> {
    const disk = this.sedDisk();
    if (!disk || !this.appliesPassword()) {
      return of(null);
    }

    const params = { name: disk.name, password: this.model().password };
    return disk.status === SedStatus.Uninitialized
      ? this.api.call('disk.setup_sed', [params])
      : this.api.call('disk.unlock_sed', [params]);
  }
}
