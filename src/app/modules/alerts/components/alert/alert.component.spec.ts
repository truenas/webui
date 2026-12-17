import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import {
  byText, createComponentFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import { EffectsModule } from '@ngrx/effects';
import { Store, StoreModule } from '@ngrx/store';
import { TnIconButtonHarness, TnTooltipDirective } from '@truenas/ui-components';
import { FakeFormatDateTimePipe } from 'app/core/testing/classes/fake-format-datetime.pipe';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { AlertClassName } from 'app/enums/alert-class-name.enum';
import { AlertLevel } from 'app/enums/alert-level.enum';
import { AdvancedConfig } from 'app/interfaces/advanced-config.interface';
import { AlertWithDuplicates } from 'app/interfaces/smart-alert.interface';
import { SystemGeneralConfig } from 'app/interfaces/system-config.interface';
import { AlertComponent } from 'app/modules/alerts/components/alert/alert.component';
import { AlertPageObject } from 'app/modules/alerts/components/alert/alert.page-object';
import { AlertEffects } from 'app/modules/alerts/store/alert.effects';
import { adapter, alertReducer, alertsInitialState } from 'app/modules/alerts/store/alert.reducer';
import { alertStateKey } from 'app/modules/alerts/store/alert.selectors';
import { DocsUrlService } from 'app/services/docs-url.service';
import { systemConfigLoaded } from 'app/store/system-config/system-config.actions';
import { systemConfigReducer, SystemConfigState } from 'app/store/system-config/system-config.reducer';
import { systemConfigStateKey } from 'app/store/system-config/system-config.selectors';

const dummyAlert = {
  id: '79',
  key: 'cpu-alert',
  datetime: {
    // 17 Nov 2026 10:00:02 in Los Angeles; Jest runs in Europe/Kiev, where it is 20:00:02.
    $date: Date.UTC(2026, 10, 17, 18, 0, 2),
  },
  node: 'Active Controller (A)',
  level: AlertLevel.Critical,
  formatted: 'CPU is on fire',
  klass: AlertClassName.ApiKeyRevoked,
  dismissed: false,
  duplicateCount: 1,
  objectCount: 1,
  allIds: ['79'],
} as unknown as AlertWithDuplicates;

describe('AlertComponent', () => {
  let spectator: Spectator<AlertComponent>;
  let alert: AlertPageObject;

  const createComponent = createComponentFactory({
    component: AlertComponent,
    imports: [
      StoreModule.forRoot({
        [alertStateKey]: alertReducer,
        [systemConfigStateKey]: systemConfigReducer,
      }, {
        initialState: {
          [alertStateKey]: adapter.setAll([dummyAlert], alertsInitialState),
          [systemConfigStateKey]: {
            generalConfig: {
              timezone: 'America/Los_Angeles',
            },
          } as SystemConfigState,
        },
      }),
      EffectsModule.forRoot([AlertEffects]),
    ],
    declarations: [
      FakeFormatDateTimePipe,
    ],
    providers: [
      mockAuth(),
      mockProvider(DocsUrlService, { versioned: jest.fn((url: string) => url) }),
      mockApi([
        mockCall('alert.dismiss', null),
        mockCall('alert.restore', null),
      ]),
    ],
  });

  beforeEach(() => {
    spectator = createComponent({
      props: {
        alert: dummyAlert,
      },
    });

    alert = new AlertPageObject(spectator);
  });

  it('shows alert level', () => {
    expect(alert.levelElement).toHaveText('Critical');
  });

  it('shows alert message', () => {
    expect(alert.messageElement).toHaveExactText('CPU is on fire');
  });

  it('shows an alert node on an HA system', () => {
    spectator.setInput('isHaLicensed', true);
    expect(alert.nodeElement).toHaveExactText('Active Controller (A)');
  });

  it('shows an alert icon', () => {
    const iconName = alert.getIconName();
    expect(iconName).toBe('mdi-alert-circle');
  });

  it('drops the "Dismissed" icon tooltip once a dismissed alert is reopened', () => {
    const iconTooltip = (): unknown => spectator.query(TnTooltipDirective, { parentSelector: '.alert-icon' })!.message();

    spectator.setInput('alert', { ...dummyAlert, dismissed: true });
    expect(iconTooltip()).toBe('Dismissed');

    spectator.setInput('alert', { ...dummyAlert, dismissed: false });
    expect(iconTooltip()).toBeFalsy();
    expect(alert.getIconName()).toBe('mdi-alert-circle');
  });

  it.each([
    [AlertLevel.Error, 'mdi-alert-circle', 'error'],
    [AlertLevel.Warning, 'mdi-alert', 'warn'],
    [AlertLevel.Info, 'mdi-information', 'primary'],
  ])('styles a %s alert with its own icon and colour', (level, iconName, colorClass) => {
    spectator.setInput('alert', { ...dummyAlert, level });

    expect(alert.getIconName()).toBe(iconName);
    expect(spectator.query('.alert-icon')).toHaveClass(colorClass);
    expect(spectator.query('.alert-level')).toHaveClass(colorClass);
  });

  it('marks a one-shot alert and explains that it is not dismissed automatically', () => {
    spectator.setInput('alert', { ...dummyAlert, level: AlertLevel.Notice, one_shot: true });

    expect(alert.getIconName()).toBe('mdi-bell-ring');
    expect(spectator.query('.alert-icon')).toHaveClass('primary');
    expect(spectator.query(TnTooltipDirective, { parentSelector: '.alert-icon' })!.message())
      .toBe("This is a ONE-SHOT Notice alert; it won't be dismissed automatically");
  });

  it('shows a dismissed alert with a check icon and no level colour', () => {
    spectator.setInput('alert', { ...dummyAlert, dismissed: true });

    expect(alert.getIconName()).toBe('mdi-check-circle');
    expect(spectator.query('.alert-icon')!.className.trim()).toBe('alert-icon');
    expect(spectator.element).toHaveClass('dismissed');
  });

  it('shows the alert time on the NAS clock, next to the NAS time zone', () => {
    expect(alert.dateTimeElement!.textContent!.replace(/\s{2,}/g, ' ').trim())
      .toBe('2026-11-17 10:00:02 (America/Los_Angeles)');
  });

  it('offers the browser clock in a tooltip when the browser is in another time zone', () => {
    const timeTooltip = spectator.query(TnTooltipDirective, { parentSelector: '.alert-time' })!;

    expect(timeTooltip.message()).toBe('Browser time: 2026-11-17 20:00:02');
    expect(timeTooltip.disabled()).toBe(false);
    expect(spectator.query('.alert-time .has-time-difference')).toExist();
  });

  it('drops the browser-time tooltip when the browser and the NAS share a time zone', () => {
    spectator.inject(Store).dispatch(systemConfigLoaded({
      generalConfig: { timezone: 'Europe/Kiev' } as SystemGeneralConfig,
      advancedConfig: {} as AdvancedConfig,
    }));
    spectator.detectChanges();

    expect(spectator.query(TnTooltipDirective, { parentSelector: '.alert-time' })!.disabled()).toBe(true);
    expect(spectator.query('.alert-time .has-time-difference')).not.toExist();
    expect(alert.dateTimeElement!.textContent!.replace(/\s{2,}/g, ' ').trim())
      .toBe('2026-11-17 20:00:02 (Europe/Kiev)');
  });

  it('falls back to the browser clock with no time-zone label while the NAS time zone is unknown', () => {
    spectator.inject(Store).dispatch(systemConfigLoaded({
      generalConfig: {} as SystemGeneralConfig,
      advancedConfig: {} as AdvancedConfig,
    }));
    spectator.detectChanges();

    expect(alert.dateTimeElement!.textContent!.trim()).toBe('2026-11-17 20:00:02');
  });

  it('dismisses an open alert when Dismiss link is pressed', () => {
    const store$ = spectator.inject(Store);
    const dispatchSpy = jest.spyOn(store$, 'dispatch');

    alert.clickDismissLink();

    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: '[Alert Panel] Dismiss Pressed',
        ids: ['79'],
      }),
    );
  });

  it('dismisses an open alert when the dismiss icon button is pressed', async () => {
    const store$ = spectator.inject(Store);
    const dispatchSpy = jest.spyOn(store$, 'dispatch');

    const dismissButton = await TestbedHarnessEnvironment.loader(spectator.fixture)
      .getHarness(TnIconButtonHarness.with({ name: 'mdi-close' }));
    await dismissButton.click();

    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: '[Alert Panel] Dismiss Pressed',
        ids: ['79'],
      }),
    );
  });

  it('shows smart action button for enhanced alerts', () => {
    const actionButton = spectator.query(byText('Go to API keys'))!;
    expect(actionButton).toExist();
  });

  it('reopens a dismissed alert when Re-open link is pressed', () => {
    spectator.setInput('alert', { ...dummyAlert, dismissed: true });

    const store$ = spectator.inject(Store);
    const dispatchSpy = jest.spyOn(store$, 'dispatch');

    alert.clickReopenLink();

    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: '[Alert Panel] Reopen Pressed',
        ids: ['79'],
      }),
    );
  });

  it('shows only the first sentence of a long message, expanding in place on View More', () => {
    const longMessage = 'Pool is degraded and needs attention right away. '
      + 'Replace the failed disk and run a scrub afterwards.';
    spectator.setInput('alert', { ...dummyAlert, formatted: longMessage });

    expect(alert.messageElement).toHaveExactText('Pool is degraded and needs attention right away.');

    const expandButton = spectator.query(byText('View More'))!;
    expect(expandButton).toExist();

    spectator.click(expandButton);

    // A single alert expands in place, rather than repeating its opening sentence below.
    expect(alert.messageElement).toHaveExactText(longMessage);
    expect(spectator.query('.alert-detail')).not.toExist();
    expect(spectator.query(byText('Collapse'))).toExist();
  });

  it('points the toggle at the region that actually changes', () => {
    const longMessage = 'Pool is degraded and needs attention right away. '
      + 'Replace the failed disk and run a scrub afterwards.';
    spectator.setInput('alert', { ...dummyAlert, formatted: longMessage });
    spectator.click(spectator.query(byText('View More'))!);

    const toggle = spectator.query(byText('Collapse'))!;
    const controlled = spectator.query(`#${toggle.getAttribute('aria-controls')}`);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    // A single alert expands in place, so the revealed text lives in the message line.
    expect(controlled).toHaveDescendant('.alert-message');
    expect(controlled!.textContent).toContain('Replace the failed disk');
  });

  it('does not offer View More when the message is already short', () => {
    expect(spectator.query(byText('View More'))).not.toExist();
  });

  it('shows a group summary and every message when several alerts are consolidated', () => {
    spectator.setInput('alert', {
      ...dummyAlert,
      duplicateCount: 2,
      objectCount: 2,
      allIds: ['79', '80'],
      groupedMessages: ['API key "one" was revoked', 'API key "two" was revoked'],
    } as AlertWithDuplicates);

    expect(alert.messageElement).toHaveExactText('2 API keys have been revoked');

    spectator.click(spectator.query(byText('View More'))!);

    const details = spectator.queryAll('.alert-detail').map((element) => element.textContent?.trim());
    expect(details).toEqual(['API key "one" was revoked', 'API key "two" was revoked']);
  });

  it('drops object-scoped actions on a consolidated alert', () => {
    const cloudBackup = {
      ...dummyAlert,
      klass: AlertClassName.CloudBackupTaskFailed,
      formatted: 'Cloud Backup Task "Nightly" failed.',
      args: [{ id: 7, name: 'Nightly' }],
    } as unknown as AlertWithDuplicates;

    spectator.setInput('alert', cloudBackup);
    expect(spectator.query(byText('Rerun Cloud Backup'))).toExist();

    spectator.setInput('alert', {
      ...cloudBackup,
      duplicateCount: 2,
      objectCount: 2,
      allIds: ['79', '80'],
    } as AlertWithDuplicates);

    // Rerunning would only cover the newest task in the group.
    expect(spectator.query(byText('Rerun Cloud Backup'))).not.toExist();
    expect(spectator.query(byText('View Cloud Backup'))).toExist();
  });

  it('dismisses every consolidated alert at once', () => {
    spectator.setInput('alert', {
      ...dummyAlert,
      duplicateCount: 2,
      objectCount: 2,
      allIds: ['79', '80'],
    } as AlertWithDuplicates);

    const store$ = spectator.inject(Store);
    const dispatchSpy = jest.spyOn(store$, 'dispatch');

    spectator.click(spectator.query(byText('Dismiss All (2)'))!);

    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: '[Alert Panel] Dismiss Pressed',
        ids: ['79', '80'],
      }),
    );
  });
});
