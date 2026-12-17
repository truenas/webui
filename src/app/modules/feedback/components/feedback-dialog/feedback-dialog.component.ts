import { DialogRef } from '@angular/cdk/dialog';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, TemplateRef, computed, inject, signal, viewChild,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { TnDialogShellComponent } from '@truenas/ui-components';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { FileTicketComponent } from 'app/modules/feedback/components/file-ticket/file-ticket.component';
import { FileTicketLicensedComponent } from 'app/modules/feedback/components/file-ticket-licensed/file-ticket-licensed.component';
import { FeedbackForm } from 'app/modules/feedback/interfaces/feedback-form';
import { FakeProgressBarComponent } from 'app/modules/loader/components/fake-progress-bar/fake-progress-bar.component';
import { EntitlementsService } from 'app/services/entitlements.service';

@Component({
  selector: 'ix-feedback-dialog',
  templateUrl: './feedback-dialog.component.html',
  styleUrls: ['./feedback-dialog.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.loading]': 'isLoading()',
  },
  imports: [
    TnDialogShellComponent,
    FakeProgressBarComponent,
    FileTicketLicensedComponent,
    FileTicketComponent,
    NgTemplateOutlet,
    TranslateModule,
  ],
})
export class FeedbackDialog {
  private entitlements = inject(EntitlementsService);
  protected dialogRef = inject<DialogRef<unknown, FeedbackDialog>>(DialogRef);

  protected readonly isLoading = signal(false);

  /** Middleware picks the ticket path on this same key. */
  protected readonly hasSupport = this.entitlements.entitled(EntitlementFeature.Support);

  // Only one feedback form is rendered at a time; each provides the FeedbackForm
  // token, so a single query resolves to whichever is active.
  private activeForm = viewChild(FeedbackForm);

  // Action buttons live in the active form component; project them into the shell footer.
  protected readonly actionsTemplate = computed<TemplateRef<unknown> | undefined>(() => {
    return this.activeForm()?.dialogActions();
  });

  onIsLoadingChange(isLoading: boolean): void {
    this.isLoading.set(isLoading);
    this.dialogRef.disableClose = isLoading;
  }
}
