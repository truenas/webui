import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, required, validate } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnButtonComponent, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
  TnSelectComponent, TnTestIdDirective, TnTooltipDirective,
} from '@truenas/ui-components';
import { omit } from 'lodash-es';
import { finalize, map, switchMap } from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { singleArrayToOptions } from 'app/helpers/operators/options.operators';
import { helptextNvmeOf } from 'app/helptext/sharing/nvme-of/nvme-of';
import {
  NvmeOfDhchapHash, NvmeOfHost, toNvmeOfHost, toNvmeOfHostCreateArgs,
} from 'app/interfaces/nvme-of.interface';
import { DetailsItemComponent } from 'app/modules/details-table/details-item/details-item.component';
import { DetailsTableComponent } from 'app/modules/details-table/details-table.component';
import { EditableComponent } from 'app/modules/forms/editable/editable.component';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface HostFormModel {
  hostnqn: string;
  description: string;
  requireHostAuthentication: boolean;
  dhchap_hash: string;
  dhchap_dhgroup: string | null;
  dhchap_key: string | null;
  dhchap_ctrl_key: string | null;
  addDhKeyExchange: boolean;
}

const nqnPattern = /^nqn\.\d{4}-\d{2}\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)*(:.*)?$/;

@Component({
  selector: 'ix-host-form',
  templateUrl: './host-form.component.html',
  styleUrls: ['./host-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnButtonComponent,
    TnSelectComponent,
    EditableComponent,
    DetailsTableComponent,
    DetailsItemComponent,
    TnTooltipDirective,
    TnTestIdDirective,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class HostFormComponent extends IxFormHostForm<NvmeOfHost | null, HostFormModel> implements OnInit {
  private api = inject(ApiService);
  private errorHandler = inject(ErrorHandlerService);
  private serverErrors = inject(SignalFormErrors);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  /** Edit data supplied by a `<tn-side-panel>` host. */
  readonly host = input<NvmeOfHost | undefined>(undefined);

  // Captured on a successful submit so the inherited `closed` can hand the created/updated record
  // back to the side-panel host (and through it to the add-host picker).
  private createdRecord: NvmeOfHost | null = null;

  private existingHost = signal<NvmeOfHost | null>(null);

  protected isNew = computed(() => !this.existingHost());

  protected hashOptions$ = this.api.call('nvmet.host.dhchap_hash_choices').pipe(singleArrayToOptions());
  protected dhGroupOptions$ = this.api.call('nvmet.host.dhchap_dhgroup_choices').pipe(singleArrayToOptions());

  private readonly model = signal<HostFormModel>({
    hostnqn: '',
    description: '',
    requireHostAuthentication: false,
    dhchap_hash: 'SHA-256',
    dhchap_dhgroup: '4096-BIT',
    dhchap_key: null,
    dhchap_ctrl_key: null,
    addDhKeyExchange: false,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.hostnqn);
    validate(path.hostnqn, ({ value }) => this.validateNqn(value()));
    this.serverErrors.apply(path);
  });

  /** Checks the format of a host NQN; an empty one is left to `required`. */
  private validateNqn(value: string): { kind: string; message: string } | null {
    if (!value) {
      return null;
    }

    if (!value.startsWith('nqn.')) {
      return {
        kind: 'nqnFormat',
        message: this.translate.instant('Host NQN must start with "nqn." followed by a date and domain (e.g., nqn.2014-08.org.nvmexpress)'),
      };
    }

    if (value.length < 11) {
      return {
        kind: 'nqnMinLength',
        message: this.translate.instant('Host NQN must be at least 11 characters long'),
      };
    }

    if (value.length > 223) {
      return {
        kind: 'nqnMaxLength',
        message: this.translate.instant('Host NQN cannot exceed 223 characters'),
      };
    }

    // Check for basic format: nqn.YYYY-MM.domain
    if (!nqnPattern.test(value)) {
      return {
        kind: 'nqnInvalid',
        message: this.translate.instant('Invalid NQN format. Must be: nqn.YYYY-MM.reverse-domain-name (e.g., nqn.2014-08.com.example or nqn.2014-08.org.nvmexpress:host1)'),
      };
    }

    return null;
  }

  protected readonly requireHostAuthentication = computed(() => this.model().requireHostAuthentication);
  protected readonly addDhKeyExchange = computed(() => this.model().addDhKeyExchange);
  protected readonly dhchapHash = computed(() => this.model().dhchap_hash);
  protected readonly dhchapDhgroup = computed(() => this.model().dhchap_dhgroup);
  protected readonly hasNqn = computed(() => Boolean(this.model().hostnqn));

  protected isGeneratingHostKey = signal(false);
  protected isGeneratingTrueNasKey = signal(false);

  readonly requiredRoles = [Role.SharingNvmeTargetWrite];

  protected onFormClosed(): void {
    this.closed.emit(this.createdRecord);
  }

  ngOnInit(): void {
    const existingHost = this.host();

    if (existingHost) {
      this.existingHost.set(existingHost);

      this.model.set(patchModelValue(this.model(), toFormModel({
        ...existingHost,
        requireHostAuthentication: Boolean(existingHost.dhchap_key),
        addDhKeyExchange: Boolean(existingHost.dhchap_dhgroup),
      })));
      this.form().reset();
    }
  }

  protected generateHostKey(): void {
    this.isGeneratingHostKey.set(true);
    const { dhchap_hash: hash, hostnqn } = this.model();
    this.api.call('nvmet.host.generate_key', [hash as NvmeOfDhchapHash, hostnqn])
      .pipe(
        finalize(() => this.isGeneratingHostKey.set(false)),
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((key) => {
        this.model.update((model) => ({ ...model, dhchap_key: key }));
      });
  }

  protected generateTrueNasKey(): void {
    this.isGeneratingTrueNasKey.set(true);
    this.api.call('nvmet.global.config').pipe(
      switchMap((config) => {
        return this.api.call('nvmet.host.generate_key', [this.model().dhchap_hash as NvmeOfDhchapHash, config.basenqn]);
      }),
    )
      .pipe(
        finalize(() => this.isGeneratingTrueNasKey.set(false)),
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((key) => {
        this.model.update((model) => ({ ...model, dhchap_ctrl_key: key }));
      });
  }

  protected handleSubmit = (): SubmitResult => {
    const value = this.model();
    const payload = {
      ...omit(value, 'requireHostAuthentication', 'addDhKeyExchange'),
      dhchap_key: value.requireHostAuthentication ? value.dhchap_key : null,
      dhchap_dhgroup: (value.requireHostAuthentication && value.addDhKeyExchange) ? value.dhchap_dhgroup : null,
    };

    const request$ = (this.isNew()
      ? this.api.call('nvmet.host.create', [toNvmeOfHostCreateArgs(payload)])
      : this.api.call('nvmet.host.update', [this.existingHost().id, toNvmeOfHostCreateArgs(payload)])).pipe(map(toNvmeOfHost));

    return {
      request$,
      successMessage: this.isNew()
        ? this.translate.instant('Host added')
        : this.translate.instant('Host updated'),
      onSuccess: (record) => {
        this.createdRecord = record as NvmeOfHost;
      },
    };
  };

  protected readonly helptext = helptextNvmeOf;
}
