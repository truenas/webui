import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal,
} from '@angular/core';
import { form, hidden, required } from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnDialog, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent,
} from '@truenas/ui-components';
import { filter, take } from 'rxjs/operators';
import { JobState } from 'app/enums/job-state.enum';
import { Role } from 'app/enums/role.enum';
import { helptextSystemCertificates } from 'app/helptext/system/certificates';
import { Certificate } from 'app/interfaces/certificate.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import {
  SidePanelFooterMenu, SidePanelFooterMenuItem,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  CertificateAcmeAddComponent,
} from 'app/pages/credentials/certificates-dash/certificate-acme-add/certificate-acme-add.component';
import { CertificateDetailsComponent } from 'app/pages/credentials/certificates-dash/certificate-details/certificate-details.component';
import {
  ViewCertificateDialogData,
} from 'app/pages/credentials/certificates-dash/view-certificate-dialog/view-certificate-dialog-data.interface';
import {
  ViewCertificateDialog,
} from 'app/pages/credentials/certificates-dash/view-certificate-dialog/view-certificate-dialog.component';

interface CertificateEditModel {
  name: string;
  add_to_trusted_store: boolean;
  renew_days: number | null;
}

@Component({
  selector: 'ix-certificate-edit',
  templateUrl: './certificate-edit.component.html',
  styleUrls: ['./certificate-edit.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    CertificateDetailsComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class CertificateEditComponent extends IxFormHostForm<boolean, CertificateEditModel> implements OnInit {
  private api = inject(ApiService);
  private tnDialog = inject(TnDialog);
  private translate = inject(TranslateService);
  private formPanel = inject(FormSidePanelService);
  private destroyRef = inject(DestroyRef);
  private serverErrors = inject(SignalFormErrors);

  protected readonly requiredRoles = [Role.CertificateWrite];

  private readonly model = signal<CertificateEditModel>({
    name: '',
    add_to_trusted_store: false,
    renew_days: null,
  });

  /**
   * Renew days only exists for an ACME certificate, and a CSR is never added to the trusted store, so
   * those fields are hidden and left out of the payload otherwise.
   */
  protected readonly form = form(this.model, (path) => {
    required(path.name);
    hidden(path.renew_days, { when: () => !this.editingCertificate()?.acme });
    hidden(path.add_to_trusted_store, { when: () => !!this.editingCertificate()?.cert_type_CSR });
    this.serverErrors.apply(path);
  });

  certificate: Certificate | undefined;

  /** Record to edit, supplied by the `<tn-side-panel>` host. */
  readonly editingCertificate = input<Certificate | undefined>(undefined);

  readonly helptext = helptextSystemCertificates;

  protected readonly InputType = InputType;

  get isCsr(): boolean {
    return !!this.certificate?.cert_type_CSR;
  }

  /**
   * Secondary actions rendered as a dropdown in the `<tn-side-panel>` footer next to Save (read by
   * the host container every change-detection cycle). Derived from the editing certificate; resolves
   * to `undefined` on the create path so the host renders no menu.
   */
  readonly footerMenu = computed<SidePanelFooterMenu | undefined>(() => {
    const certificate = this.editingCertificate();
    if (!certificate) {
      return undefined;
    }
    const isCsr = !!certificate.cert_type_CSR;
    const items: SidePanelFooterMenuItem[] = [
      {
        label: isCsr ? T('View/Download CSR') : T('View/Download Certificate'),
        testId: 'view-certificate-or-csr',
        onClick: () => this.onViewCertificatePressed(),
      },
      {
        label: T('View/Download Key'),
        testId: 'view-key',
        onClick: () => this.onViewKeyPressed(),
      },
    ];
    if (isCsr) {
      items.push({
        label: T('Create ACME Certificate'),
        testId: 'create-acme-certificate',
        requiredRoles: this.requiredRoles,
        onClick: () => this.onCreateAcmePressed(),
      });
    }
    return { label: T('Actions'), testId: 'certificate-actions', items };
  });

  ngOnInit(): void {
    this.certificate = this.editingCertificate();
  }

  onViewCertificatePressed(): void {
    this.tnDialog.open(ViewCertificateDialog, {
      data: {
        certificate: this.isCsr ? this.certificate.CSR : this.certificate.certificate,
        name: this.certificate.name,
        extension: this.isCsr ? 'csr' : 'crt',
        mimeType: this.isCsr ? 'application/pkcs10' : 'application/x-x509-user-cert',
      } as ViewCertificateDialogData,
    });
  }

  onViewKeyPressed(): void {
    this.tnDialog.open(ViewCertificateDialog, {
      data: {
        certificate: this.certificate.privatekey,
        name: this.certificate.name,
        extension: 'key',
        mimeType: 'application/x-pem-file',
      } as ViewCertificateDialogData,
    });
  }

  onCreateAcmePressed(): void {
    // Open the ACME form for the same CSR (stacked over this panel). On success, close
    // this edit panel with a saved result so the opener's `onSuccess` fires and the
    // dashboard reloads — matching the legacy SlideIn `swap()`, which preserved the
    // original opener's success chain. On cancel, this panel stays open underneath.
    this.formPanel.open(CertificateAcmeAddComponent, {
      title: this.translate.instant('Create ACME Certificate'),
      inputs: { csr: this.certificate },
    }).onSuccess(() => this.closed.emit(true), this.destroyRef);
  }

  protected handleSubmit = (): SubmitResult => {
    const payload = activeValue(this.form);

    return {
      // `api.job` reports progress before it finishes; wait for the terminal Success state rather
      // than letting `<ix-form>`'s `take(1)` treat the queued job as a completed save.
      request$: this.api.job('certificate.update', [this.certificate.id, payload]).pipe(
        filter((job) => job.state === JobState.Success),
        take(1),
      ),
      successMessage: this.translate.instant('Certificate updated.'),
    };
  };
}
