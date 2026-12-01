import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, inject, OnInit, signal,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  applyEach, form, pattern, required,
} from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType,
  TnCheckboxComponent, TnCheckboxGroupComponent, TnFormFieldComponent, TnFormListComponent,
  TnFormListItemComponent, TnFormSectionComponent, TnInputComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import {
  combineLatest,
  filter,
  forkJoin,
  take,
} from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { singleArrayToOptions } from 'app/helpers/operators/options.operators';
import { helptextApps } from 'app/helptext/apps/apps';
import { IxIpInputWithNetmaskComponent } from 'app/modules/forms/controls/ix-ip-input-with-netmask/ix-ip-input-with-netmask.component';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { UrlValidationService } from 'app/modules/forms/ix-forms/validators/url-validation.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { requiredList, validateIpAddress } from 'app/modules/forms/signal-forms/signal-validators';
import { ApiService } from 'app/modules/websocket/api.service';
import { DockerStore } from 'app/pages/apps/store/docker.store';
import { AppState } from 'app/store';
import { advancedConfigUpdated } from 'app/store/system-config/system-config.actions';

interface AddressPoolRow {
  base: string;
  size: number | null;
}

interface RegistryMirrorRow {
  url: string;
  insecure: boolean;
}

interface AppsSettingsModel {
  preferred_trains: string[];
  nvidia: boolean;
  enable_image_updates: boolean;
  address_pools: AddressPoolRow[];
  registry_mirrors: RegistryMirrorRow[];
}

@Component({
  selector: 'ix-apps-settings',
  templateUrl: './apps-settings.component.html',
  styleUrls: ['./apps-settings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    IxFormComponent,
    signalFormImports,
    TnFormSectionComponent,
    IxIpInputWithNetmaskComponent,
    TnCheckboxComponent,
    TnCheckboxGroupComponent,
    TnFormFieldComponent,
    TnFormListComponent,
    TnFormListItemComponent,
    TnInputComponent,
    TnTestIdDirective,
    TranslateModule,
  ],
  providers: [
    DockerStore,
    SignalFormErrors,
  ],
})
export class AppsSettingsComponent extends IxFormHostForm<boolean, AppsSettingsModel> implements OnInit {
  private dockerStore = inject(DockerStore);
  private readonly dockerConfig$ = toObservable(this.dockerStore.dockerConfig).pipe(filter(Boolean), take(1));
  private api = inject(ApiService);
  private store$ = inject<Store<AppState>>(Store);
  private translate = inject(TranslateService);
  private urlValidationService = inject(UrlValidationService);
  private serverErrors = inject(SignalFormErrors);

  protected readonly InputType = InputType;
  protected showNvidiaCheckbox = signal(false);
  readonly requiredRoles = [Role.AppsWrite, Role.CatalogWrite];

  private readonly model = signal<AppsSettingsModel>({
    preferred_trains: [],
    nvidia: false,
    enable_image_updates: true,
    address_pools: [],
    registry_mirrors: [],
  });

  protected readonly form = form(this.model, (path) => {
    requiredList(path.preferred_trains);
    applyEach(path.address_pools, (pool) => {
      required(pool.base);
      validateIpAddress(pool.base, { cidr: true });
      required(pool.size);
    });
    applyEach(path.registry_mirrors, (mirror) => {
      required(mirror.url);
      pattern(mirror.url, this.urlValidationService.urlRegex);
    });
    this.serverErrors.apply(path);
  });

  protected allTrains$ = this.api.call('catalog.trains').pipe(
    singleArrayToOptions(),
  );

  readonly tooltips = {
    preferred_trains: helptextApps.settingsForm.preferredTrains.tooltip,
    install_nvidia_driver: helptextApps.settingsForm.installNvidiaDriver.tooltip,
    registry_mirrors: helptextApps.settingsForm.registryMirrors.generalTooltip,
  };

  constructor() {
    super();
    this.dockerStore.initialize();
  }

  ngOnInit(): void {
    this.loadConfig();
  }

  private loadConfig(): void {
    this.loadFormConfig(
      combineLatest([
        this.api.call('catalog.config'),
        this.dockerConfig$,
        this.api.call('system.advanced.nvidia_present'),
        this.api.call('system.advanced.config'),
      ]),
      ([catalogConfig, dockerConfig, hasNvidiaCard, advancedConfig]) => {
        this.showNvidiaCheckbox.set(hasNvidiaCard || advancedConfig.nvidia);

        this.model.set({
          preferred_trains: catalogConfig.preferred_trains,
          nvidia: advancedConfig.nvidia,
          enable_image_updates: dockerConfig.enable_image_updates,
          address_pools: dockerConfig.address_pools,
          registry_mirrors: dockerConfig.registry_mirrors || [],
        });
      },
    );
  }

  protected addAddressPool(): void {
    this.model.update((model) => ({
      ...model,
      address_pools: [...model.address_pools, { base: '', size: null }],
    }));
  }

  protected removeAddressPool(index: number): void {
    this.model.update((model) => ({
      ...model,
      address_pools: model.address_pools.filter((_, i) => i !== index),
    }));
  }

  protected addRegistryMirror(): void {
    this.model.update((model) => ({
      ...model,
      registry_mirrors: [...model.registry_mirrors, { url: '', insecure: false }],
    }));
  }

  protected removeRegistryMirror(index: number): void {
    this.model.update((model) => ({
      ...model,
      registry_mirrors: model.registry_mirrors.filter((_, i) => i !== index),
    }));
  }

  protected handleSubmit = ({ allValues }: FormSubmitEvent<AppsSettingsModel>): SubmitResult => ({
    request$: forkJoin([
      this.api.call('catalog.update', [{ preferred_trains: allValues.preferred_trains }]),
      this.api.job('docker.update', [{
        enable_image_updates: allValues.enable_image_updates,
        address_pools: allValues.address_pools,
        registry_mirrors: allValues.registry_mirrors,
      }]),
      ...(this.showNvidiaCheckbox()
        ? [this.api.call('system.advanced.update', [{ nvidia: allValues.nvidia }])]
        : []),
    ]),
    successMessage: this.translate.instant('Settings saved'),
    onSuccess: () => {
      if (this.showNvidiaCheckbox()) {
        this.store$.dispatch(advancedConfigUpdated());
      }
    },
  });

  protected readonly helptext = helptextApps;
}
