import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, OnInit, signal, inject, input,
} from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  applyEach, form, hidden, required, validateAsync,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnFormFieldComponent, TnFormListComponent, TnFormListItemComponent, TnFormSectionComponent, TnInputComponent,
  TnRadioGroupComponent, TnSelectComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { uniq } from 'lodash-es';
import { Observable, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { IscsiAuthMethod, IscsiTargetMode, iscsiTargetModeNames } from 'app/enums/iscsi.enum';
import { Role } from 'app/enums/role.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextIscsi } from 'app/helptext/sharing';
import {
  IscsiTarget, IscsiTargetGroup, IscsiTargetUpdate, toIscsiTarget,
} from 'app/interfaces/iscsi.interface';
import { Option } from 'app/interfaces/option.interface';
import {
  IxIpInputWithNetmaskComponent,
} from 'app/modules/forms/controls/ix-ip-input-with-netmask/ix-ip-input-with-netmask.component';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { defaultDebounceTimeMs } from 'app/modules/forms/ix-forms/ix-forms.constants';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { TranslateOptionsPipe } from 'app/modules/translate/translate-options/translate-options.pipe';
import { ignoreTranslation, TranslatedString } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  FcMpioInfoBannerComponent,
} from 'app/pages/sharing/iscsi/fibre-channel-ports/fc-mpio-info-banner/fc-mpio-info-banner.component';
import {
  FcPortItemControlsComponent, FcPortRow, fcPortRowSchema, fcPortRowValue, newFcPortRow,
} from 'app/pages/sharing/iscsi/fibre-channel-ports/fc-port-item-controls/fc-port-item-controls.component';
import { TargetNameValidationService } from 'app/pages/sharing/iscsi/target/target-name-validation.service';
import { FibreChannelService } from 'app/services/fibre-channel.service';
import { IscsiService } from 'app/services/iscsi.service';
import { LicenseService } from 'app/services/license.service';

interface TargetGroupRow {
  portal: number | null;
  initiator: number | null;
  authmethod: IscsiAuthMethod;
  auth: number | null;
}

/**
 * Authorized networks are rows of objects, not strings, so a removed row takes its touched state and errors
 * with it; {@link TargetFormComponent.handleSubmit} flattens them back.
 */
interface TargetFormModel {
  name: string;
  alias: string;
  mode: IscsiTargetMode;
  groups: TargetGroupRow[];
  auth_networks: { network: string }[];
  fcPorts: FcPortRow[];
}

function newGroupRow(group: Partial<IscsiTargetGroup> = {}): TargetGroupRow {
  return {
    portal: group.portal ?? null,
    initiator: group.initiator ?? null,
    authmethod: group.authmethod ?? IscsiAuthMethod.None,
    auth: group.auth ?? null,
  };
}

/** A group row as the API takes it: a fresh object, without the row tracking signal forms adds. */
function toTargetGroup({
  portal, initiator, authmethod, auth,
}: TargetGroupRow): IscsiTargetGroup {
  return {
    portal, initiator, authmethod, auth,
  } as IscsiTargetGroup;
}

const usesFibreChannel = (mode: IscsiTargetMode): boolean => {
  return mode === IscsiTargetMode.Fc || mode === IscsiTargetMode.Both;
};

const usesIscsi = (mode: IscsiTargetMode): boolean => {
  return mode === IscsiTargetMode.Iscsi || mode === IscsiTargetMode.Both;
};

@Component({
  selector: 'ix-target-form',
  templateUrl: './target-form.component.html',
  styleUrls: ['./target-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFormListComponent,
    TnFormListItemComponent,
    NgTemplateOutlet,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnRadioGroupComponent,
    TnSelectComponent,
    IxIpInputWithNetmaskComponent,
    FcPortItemControlsComponent,
    FcMpioInfoBannerComponent,
    TranslateModule,
    TranslateOptionsPipe,
    AsyncPipe,
    TnTestIdDirective,
  ],
  providers: [SignalFormErrors],
})
export class TargetFormComponent extends IxFormHostForm<boolean, TargetFormModel> implements OnInit {
  protected iscsiService = inject(IscsiService);
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private fcService = inject(FibreChannelService);
  private license = inject(LicenseService);
  private targetNameValidationService = inject(TargetNameValidationService);
  private serverErrors = inject(SignalFormErrors);
  private destroyRef = inject(DestroyRef);

  /** Edit data supplied by the `<tn-side-panel>` host. */
  readonly targetData = input<IscsiTarget | undefined>(undefined);

  get isNew(): boolean {
    return !this.editingTarget;
  }

  protected readonly showPortControls = computed(() => usesFibreChannel(this.model().mode));
  protected readonly showGroupsControls = computed(() => usesIscsi(this.model().mode));

  hasFibreChannel = toSignal(this.license.hasFibreChannel$);

  readonly helptext = helptextIscsi;
  readonly portals$ = this.iscsiService.listPortals().pipe(
    map((portals) => {
      const opts: Option[] = portals.map((portal) => {
        const label = portal.comment ? `${portal.id} (${portal.comment})` : String(portal.id);
        return { label, value: portal.id };
      });

      return opts;
    }),
  );

  readonly initiators$ = this.iscsiService.getInitiators().pipe(
    map((initiators) => {
      const opts: Option[] = [];
      initiators.forEach((initiator) => {
        const initiatorsAllowed = initiator.initiators.length === 0
          ? this.translate.instant('ALL Initiators Allowed')
          : initiator.initiators.toString();
        const optionLabel = `${initiator.id} (${initiatorsAllowed})` as TranslatedString;
        opts.push({ label: optionLabel, value: initiator.id });
      });
      return opts;
    }),
  );

  readonly authmethods$ = of(this.helptext.target.authenticationMethodOptions);
  readonly auths$ = this.iscsiService.getAuth().pipe(
    map((auths) => {
      const opts: Option[] = [];
      const tags = uniq(auths.map((item) => item.tag));
      tags.forEach((tag) => {
        opts.push({ label: ignoreTranslation(String(tag)), value: tag });
      });
      return opts;
    }),
  );

  // A stable array, not an observable: tn-radio-group takes its options synchronously, and
  // rebuilding them per change-detection pass would re-create the whole option list.
  protected readonly modeOptions = mapToOptions(iscsiTargetModeNames, this.translate);

  protected readonly requiredRoles = [
    Role.SharingIscsiTargetWrite,
    Role.SharingIscsiWrite,
    Role.SharingWrite,
  ];

  protected editingTarget: IscsiTarget | undefined = undefined;
  protected fcHosts = signal<{ id: number; alias: string }[]>([]);
  protected availableFcPorts = signal<string[]>([]);

  private readonly model = signal<TargetFormModel>({
    name: '',
    alias: '',
    mode: IscsiTargetMode.Iscsi,
    groups: [],
    auth_networks: [],
    fcPorts: [],
  });

  readonly form = form(this.model, (path) => {
    required(path.name);
    validateAsync(path.name, {
      // An edited target keeps its own name without asking.
      params: ({ value }) => {
        const name = value();
        return name && name !== this.editingTarget?.name ? name : undefined;
      },
      debounce: defaultDebounceTimeMs,
      factory: (name) => rxResource({
        params: name,
        stream: ({ params }) => (params ? this.targetNameValidationService.checkName(params) : of(null)),
      }),
      onSuccess: (message) => (message ? { kind: 'customValidator', message } : null),
      onError: () => null,
    });

    // Groups stay in the model while Fibre Channel alone is picked, so switching back restores them; hidden,
    // they don't hold Save. The payload sends none for that mode.
    hidden(path.groups, { when: ({ valueOf }) => !usesIscsi(valueOf(path.mode)) });
    applyEach(path.groups, (group) => {
      required(group.portal);
      required(group.authmethod);
    });
    applyEach(path.auth_networks, (row) => required(row.network));
    hidden(path.fcPorts, { when: ({ valueOf }) => !usesFibreChannel(valueOf(path.mode)) });
    applyEach(path.fcPorts, fcPortRowSchema);
    this.serverErrors.apply(path);
  });

  /** What each FC row would send, which is what the physical-port checks read. */
  private readonly fcPortValues = computed(() => this.model().fcPorts.map(fcPortRowValue));

  /** The port each row has picked, by row: lets an edited row keep offering a port the others now use. */
  protected readonly currentPorts = computed(() => this.model().fcPorts.map((row) => row.port));

  /** Two FC rows on the same physical port, as messages. */
  protected readonly fcPortValidationErrors = computed(() => {
    const validation = this.fcService.validatePhysicalPortUniqueness(this.fcPortValues(), this.fcHosts());
    if (validation.valid) {
      return [];
    }

    return validation.duplicates.map((port) => this.translate.instant(
      'Physical port {port} is used multiple times. Each target port must use a different physical FC port.',
      { port },
    ));
  });

  /** Extra Save gate (FC physical port reuse + a name still being checked) ORed into `<ix-form>`. */
  protected readonly isSaveBlocked = computed(() => {
    return (this.showPortControls() && this.fcPortValidationErrors().length > 0) || this.form.name().pending();
  });

  // Array of used physical ports for each index (excluding that index)
  protected readonly usedPhysicalPortsByIndex = computed(() => {
    const ports = this.fcPortValues();
    const hosts = this.fcHosts();

    return ports.map((_item, currentIndex) => ports
      .filter((_port, idx) => idx !== currentIndex)
      .map((port) => this.fcService.getPhysicalPort(port, hosts))
      .filter((port): port is string => port !== null));
  });

  ngOnInit(): void {
    // Edit data arrives via the `targetData` input from the side-panel host.
    this.editingTarget = this.targetData();

    // Load FC hosts for validation
    this.api.query('fc.fc_host.query').pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((hosts) => {
      this.fcHosts.set(hosts.map((host) => ({ id: host.id, alias: host.alias })));
    });

    // Load available FC port choices
    this.api.call('fcport.port_choices', [false]).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((portsData) => {
      this.availableFcPorts.set(Object.keys(portsData));
    });

    if (this.editingTarget) {
      this.setTargetForEdit(this.editingTarget);

      if ([IscsiTargetMode.Fc, IscsiTargetMode.Both].includes(this.editingTarget.mode)) {
        this.loadFibreChannelPorts();
      }
    }
  }

  private setTargetForEdit(target: IscsiTarget): void {
    this.model.update((model) => ({
      ...model,
      name: target.name,
      alias: target.alias ?? '',
      mode: target.mode ?? IscsiTargetMode.Iscsi,
      groups: (target.groups ?? []).map((group) => newGroupRow(group)),
      auth_networks: (target.auth_networks ?? []).map((network) => ({ network })),
    }));
  }

  protected handleSubmit = (): SubmitResult => {
    const { name, alias, mode } = this.model();
    const values: IscsiTargetUpdate = {
      name,
      alias,
      mode,
      // Groups don't apply to a Fibre Channel only target.
      groups: mode === IscsiTargetMode.Fc
        ? []
        : this.model().groups.map(toTargetGroup),
      auth_networks: this.model().auth_networks.map((row) => row.network),
    };

    const request$: Observable<IscsiTarget> = (this.editingTarget
      ? this.api.call('iscsi.target.update', [this.editingTarget.id, values])
      : this.api.call('iscsi.target.create', [values])).pipe(
      map(toIscsiTarget),
      switchMap((target) => {
        if (!this.showPortControls()) {
          return of(target);
        }

        return this.fcService.linkFiberChannelPortsToTarget(
          target.id,
          this.fcPortValues(),
        ).pipe(map(() => target));
      }),
    );

    return {
      request$,
      successMessage: this.isNew
        ? this.translate.instant('Target added')
        : this.translate.instant('Target updated'),
      // The side-panel host doesn't forward the created/updated record, so broadcast it
      // through the shared service — `all-targets` expands and reloads on the refresh tick.
      onSuccess: (target: unknown) => this.iscsiService.refreshData(target as IscsiTarget),
    };
  };

  protected addGroup(): void {
    this.model.update((model) => ({ ...model, groups: [...model.groups, newGroupRow()] }));
  }

  protected deleteGroup(index: number): void {
    this.model.update((model) => ({ ...model, groups: model.groups.filter((_, i) => i !== index) }));
  }

  protected addNetwork(): void {
    this.model.update((model) => ({ ...model, auth_networks: [...model.auth_networks, { network: '' }] }));
  }

  protected deleteNetwork(index: number): void {
    this.model.update((model) => ({
      ...model,
      auth_networks: model.auth_networks.filter((_, i) => i !== index),
    }));
  }

  protected addFcPort(): void {
    this.model.update((model) => ({ ...model, fcPorts: [...model.fcPorts, newFcPortRow()] }));
  }

  protected deleteFcPort(index: number): void {
    this.model.update((model) => ({ ...model, fcPorts: model.fcPorts.filter((_, i) => i !== index) }));
  }

  private loadFibreChannelPorts(): void {
    this.fcService.loadTargetPorts(this.editingTarget.id).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((ports) => {
      this.model.update((model) => ({ ...model, fcPorts: ports.map((port) => newFcPortRow(port.port)) }));
    });
  }
}
