import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, inject, input, signal,
} from '@angular/core';
import { applyEach, form, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnFormFieldComponent, TnFormListComponent, TnFormListItemComponent, TnFormSectionComponent, TnInputComponent,
  TnSelectComponent,
} from '@truenas/ui-components';
import { Observable } from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { helptextIscsi } from 'app/helptext/sharing';
import { IscsiInterface, IscsiPortal } from 'app/interfaces/iscsi.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { validateIpAddress, requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { ApiService } from 'app/modules/websocket/api.service';
import { IscsiService } from 'app/services/iscsi.service';

/** The listen addresses are rows of objects, so a removed row takes its touched state and errors with it. */
interface PortalFormModel {
  comment: string;
  ip: { ip: string }[];
}

@Component({
  selector: 'ix-portal-form',
  templateUrl: './portal-form.component.html',
  styleUrls: ['./portal-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFormListComponent,
    TnFormListItemComponent,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TranslateModule,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class PortalFormComponent extends IxFormHostForm<boolean, PortalFormModel> implements OnInit {
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);
  protected api = inject(ApiService);
  protected iscsiService = inject(IscsiService);

  /** Edit data supplied by the `<tn-side-panel>` host. */
  readonly portalData = input<IscsiPortal | undefined>(undefined);

  get isNew(): boolean {
    return !this.editingIscsiPortal;
  }

  private readonly model = signal<PortalFormModel>({ comment: '', ip: [] });

  readonly form = form(this.model, (path) => {
    requiredList(path.ip);
    applyEach(path.ip, (row) => {
      required(row.ip);
      validateIpAddress(row.ip);
    });
    this.serverErrors.apply(path);
  });

  readonly labels = {
    comment: helptextIscsi.portal.descriptionLabel,
    ip: helptextIscsi.portal.ipLabel,
    port: helptextIscsi.portal.portLabel,
  };

  readonly tooltips = {
    ip: helptextIscsi.portal.ipTooltip,
    port: helptextIscsi.portal.portTooltip,
  };

  readonly listenOptions$ = this.iscsiService.getIpChoices().pipe(choicesToOptions());

  protected editingIscsiPortal: IscsiPortal | undefined;

  protected readonly requiredRoles = [
    Role.SharingIscsiPortalWrite,
    Role.SharingIscsiWrite,
    Role.SharingWrite,
  ];

  ngOnInit(): void {
    // Edit data arrives via the `portalData` input from the side-panel host.
    this.editingIscsiPortal = this.portalData();

    if (this.editingIscsiPortal) {
      this.setupForm(this.editingIscsiPortal);
    }
  }

  private setupForm(portal: IscsiPortal): void {
    this.model.set({
      comment: portal.comment ?? '',
      ip: portal.listen.map((listen) => ({ ip: listen.ip })),
    });
  }

  protected onAdd(): void {
    this.model.update((model) => ({ ...model, ip: [...model.ip, { ip: '' }] }));
  }

  protected onDelete(index: number): void {
    this.model.update((model) => ({ ...model, ip: model.ip.filter((_, i) => i !== index) }));
  }

  protected handleSubmit = (): SubmitResult => {
    const values = this.model();
    const params = {
      comment: values.comment,
      listen: values.ip.map((row) => ({ ip: row.ip })) as IscsiInterface[],
    };

    const request$: Observable<unknown> = this.editingIscsiPortal
      ? this.api.call('iscsi.portal.update', [this.editingIscsiPortal.id, params])
      : this.api.call('iscsi.portal.create', [params]);

    return {
      request$,
      successMessage: this.isNew
        ? this.translate.instant('Portal added')
        : this.translate.instant('Portal updated'),
    };
  };
}
