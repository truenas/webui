import {
  ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal,
} from '@angular/core';
import { apply, form } from '@angular/forms/signals';
import { TranslateService } from '@ngx-translate/core';
import { Role } from 'app/enums/role.enum';
import { NvmeOfNamespace } from 'app/interfaces/nvme-of.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  BaseNamespaceFormComponent,
} from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/base-namespace-form.component';
import {
  emptyNamespaceModel, NamespaceFormModel, namespaceSchema, namespaceToModel, toNamespaceChanges,
} from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/namespace-form.utils';

export interface NamespaceFormParams {
  namespace?: NvmeOfNamespace;
  subsystemId: number;
}

@Component({
  selector: 'ix-namespace-form',
  templateUrl: './namespace-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IxFormComponent,
    BaseNamespaceFormComponent,
  ],
  providers: [SignalFormErrors],
})
export class NamespaceFormComponent extends IxFormHostForm<boolean, NamespaceFormModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  /** Gates the host-rendered footer Save. */
  readonly requiredRoles = [Role.SharingNvmeTargetWrite];

  /** Form data supplied by the `tn-side-panel` host, which sets inputs before `ngOnInit`. */
  readonly namespaceData = input.required<NamespaceFormParams>();

  protected existingNamespace = computed(() => this.namespaceData().namespace);
  protected isEdit = computed(() => Boolean(this.existingNamespace()));

  private readonly model = signal<NamespaceFormModel>(emptyNamespaceModel());

  // Owned here (not by the projected base form) so `<ix-form>` can take it as a required input.
  protected readonly form = form(this.model, (path) => {
    apply(path, namespaceSchema);
    this.serverErrors.apply(path);
  });

  ngOnInit(): void {
    const namespace = this.existingNamespace();
    if (namespace) {
      this.model.set(namespaceToModel(namespace));
    }
  }

  protected handleSubmit = (): SubmitResult => {
    const payload = {
      ...toNamespaceChanges(this.model()),
      subsys_id: this.namespaceData().subsystemId,
    };

    const request$ = this.isEdit()
      ? this.api.call('nvmet.namespace.update', [this.existingNamespace().id, payload])
      : this.api.call('nvmet.namespace.create', [payload]);

    return {
      request$,
      successMessage: this.isEdit()
        ? this.translate.instant('Namespace updated.')
        : this.translate.instant('Namespace created.'),
    };
  };
}
