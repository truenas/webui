import { DialogRef } from '@angular/cdk/dialog';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import {
  createComponentFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { TnButtonHarness, TnButtonToggleGroupHarness, TnDialogHarness } from '@truenas/ui-components';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { EntitlementReason } from 'app/enums/entitlement-reason.enum';
import { OauthButtonComponent } from 'app/modules/buttons/oauth-button/oauth-button.component';
import { FeedbackDialog } from 'app/modules/feedback/components/feedback-dialog/feedback-dialog.component';
import { FileTicketComponent } from 'app/modules/feedback/components/file-ticket/file-ticket.component';
import {
  FileTicketLicensedComponent,
} from 'app/modules/feedback/components/file-ticket-licensed/file-ticket-licensed.component';
import { FeedbackService } from 'app/modules/feedback/services/feedback.service';
import { SystemGeneralService } from 'app/services/system-general.service';
import { selectEntitlements } from 'app/store/entitlements/entitlements.selectors';

describe('FeedbackDialogComponent', () => {
  let spectator: Spectator<FeedbackDialog>;
  let loader: HarnessLoader;
  let store$: MockStore;

  const createComponent = createComponentFactory({
    component: FeedbackDialog,
    providers: [
      mockProvider(FeedbackService),
      mockProvider(SystemGeneralService),
      mockProvider(DialogRef),
      mockProvider(Router),
      mockApi([
        mockCall('support.attach_ticket_max_size', 5),
      ]),
      provideMockStore({
        initialState: {
          entitlements: {
            entitlements: {
              [EntitlementFeature.Support]: {
                entitled: false,
                reason: EntitlementReason.NoLicense,
                message: 'This system is not licensed to use support.',
              },
            },
          },
          systemInfo: {
            systemInfo: null,
            entitlementFacts: null,
            isIxHardware: false,
            buildYear: 2024,
          },
        },
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    store$ = spectator.inject(MockStore);
  });

  afterEach(() => {
    store$.resetSelectors();
  });

  it('shows the header', async () => {
    const dialog = await loader.getHarness(TnDialogHarness);
    expect(await dialog.getTitle()).toBe('Send Feedback');
  });

  it('keeps the legacy close-button test id', () => {
    // tn-dialog-shell scopes its close button as button-close-<testId>, matching
    // the pre-migration test id so existing Release Engineering selectors hold.
    // (The library writes data-testid by default; main.ts maps it to data-test in the app.)
    const closeButton = spectator.query('.tn-dialog__close');
    const testId = closeButton?.getAttribute('data-test') ?? closeButton?.getAttribute('data-testid');
    expect(testId).toBe('button-close-feedback-dialog');
  });

  it('does not show a feedback type selector', async () => {
    expect(await loader.getHarnessOrNull(TnButtonToggleGroupHarness)).toBeNull();
  });

  it('shows the FileTicket form when the system is not entitled to SUPPORT', () => {
    const visibleForm = spectator.query(FileTicketComponent);
    expect(visibleForm).toExist();
    // White-box read of the child's signal input: no harness exposes "which form
    // is active / what dialogRef it received", so we assert it directly.
    expect(visibleForm!.dialogRef()).toBe(spectator.inject(DialogRef));

    expect(spectator.query(FileTicketLicensedComponent)).not.toExist();

    // The bug form projects its JIRA login action into the shell footer.
    expect(spectator.query(OauthButtonComponent)).toExist();
  });

  it('shows the FileTicketLicensed form when the system is entitled to SUPPORT', async () => {
    store$.overrideSelector(selectEntitlements, {});
    store$.refreshState();
    spectator.detectChanges();

    const visibleForm = spectator.query(FileTicketLicensedComponent);
    expect(visibleForm).toExist();
    expect(visibleForm!.dialogRef()).toBe(spectator.inject(DialogRef));

    expect(spectator.query(FileTicketComponent)).not.toExist();

    // The licensed form projects its Submit action into the shell footer.
    const submitButton = await loader.getHarness(TnButtonHarness.with({ label: 'Submit' }));
    expect(submitButton).toBeTruthy();
  });

  it('disables dialog close while the active form is loading', () => {
    const dialogRef = spectator.inject(DialogRef);

    spectator.component.onIsLoadingChange(true);
    expect(dialogRef).toHaveProperty('disableClose', true);

    spectator.component.onIsLoadingChange(false);
    expect(dialogRef).toHaveProperty('disableClose', false);
  });
});
