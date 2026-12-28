import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  debounce, form, metadata, pattern, REQUIRED, required, requiredError, validate,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType,
  TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { of, skip } from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { dockerHubRegistry, DockerRegistry, DockerRegistryPayload } from 'app/interfaces/docker-registry.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { UrlValidationService } from 'app/modules/forms/ix-forms/validators/url-validation.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ignoreTranslation } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';

interface DockerRegistryFormModel {
  /** Docker Hub's URI, or empty for Other Registry. Picks what `uri` and `name` start from, and is not saved. */
  registry: string;
  name: string;
  username: string;
  password: string;
  uri: string;
}

@Component({
  selector: 'ix-docker-registry-form',
  templateUrl: './docker-registry-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    TranslateModule,
    IxFormComponent,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnInputComponent,
    TnSelectComponent,
  ],
  providers: [SignalFormErrors],
})
export class DockerRegistryFormComponent extends IxFormHostForm<boolean, DockerRegistryFormModel> implements OnInit {
  private api = inject(ApiService);
  private serverErrors = inject(SignalFormErrors);
  private urlValidationService = inject(UrlValidationService);
  private translate = inject(TranslateService);

  /** Provided by the `<tn-side-panel>` host. */
  readonly registry = input<DockerRegistry | undefined>(undefined);
  readonly isLoggedInToDockerHub = input(false);

  readonly requiredRoles = [Role.AppsWrite];
  protected readonly InputType = InputType;

  protected readonly dockerHubRegistry = ignoreTranslation(dockerHubRegistry);

  protected registriesOptions$ = of([
    { label: this.translate.instant('Docker Hub'), value: dockerHubRegistry },
    { label: this.translate.instant('Other Registry'), value: '' },
  ]);

  private readonly model = signal<DockerRegistryFormModel>({
    registry: dockerHubRegistry,
    name: '',
    username: '',
    password: '',
    uri: '',
  });

  /** Docker Hub or Other Registry is only a choice when adding, and only while Docker Hub is not signed in to. */
  protected readonly isRegistryChoiceShown = computed(() => !this.registry() && !this.isLoggedInToDockerHub());

  protected readonly isUriShown = computed(() => !this.isRegistryChoiceShown() || !this.model().registry);

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    required(path.username);
    required(path.password);
    // The URI is taken and checked on blur, not as it is typed.
    debounce(path.uri, 'blur');
    pattern(path.uri, this.urlValidationService.urlRegex);
    // `required()`, except that a first URI still being typed is not reported as missing: the form itself is
    // invalid until it is taken, so Save stays disabled without an error under the field.
    metadata(path.uri, REQUIRED, () => this.isUriShown());
    validate(path.uri, () => (this.isUriMissing() && !this.isFirstUriBeingTyped() ? requiredError() : null));
    validate(path, () => (this.isUriMissing() && this.isFirstUriBeingTyped() ? { kind: 'uriNotTaken' } : null));
    this.serverErrors.apply(path);
  });

  private readonly isUriMissing = computed(() => this.isUriShown() && !this.model().uri);

  private readonly isFirstUriBeingTyped = computed(() => {
    const uri = this.form.uri();
    return !uri.touched() && Boolean(uri.controlValue());
  });

  constructor() {
    super();

    toObservable(computed(() => this.model().registry)).pipe(skip(1), takeUntilDestroyed()).subscribe((registry) => {
      this.model.update((model) => ({
        ...model,
        uri: registry,
        name: registry === dockerHubRegistry ? this.dockerHubName : '',
      }));
    });
  }

  ngOnInit(): void {
    const existingRegistry = this.registry();

    if (existingRegistry) {
      this.model.update((model) => patchModelValue(model, toFormModel(existingRegistry)));
    } else if (this.isRegistryChoiceShown()) {
      this.model.update((model) => ({ ...model, name: this.dockerHubName }));
    }
  }

  private get dockerHubName(): string {
    return this.translate.instant('Docker Hub');
  }

  protected handleSubmit = (event: FormSubmitEvent<DockerRegistryFormModel>): SubmitResult => {
    const payload = this.getPayload();
    const existingDockerRegistry = this.registry();

    return {
      request$: existingDockerRegistry
        ? this.api.call('app.registry.update', [existingDockerRegistry.id, payload])
        : this.api.call('app.registry.create', [payload]),
      successMessage: event.isEdit
        ? this.translate.instant('Registry updated.')
        : this.translate.instant('Registry added.'),
    };
  };

  private getPayload(): DockerRegistryPayload {
    const {
      name, username, password, uri,
    } = this.model();

    return {
      name, username, password, uri: uri || dockerHubRegistry,
    };
  }
}
