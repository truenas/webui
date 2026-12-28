import { App } from 'app/interfaces/app.interface';
import {
  AppUpdateKind, getAppUpdateChange,
} from 'app/pages/dashboard/widgets/apps/widget-app-updates/app-update-change.utils';

describe('getAppUpdateChange', () => {
  it('reports the app version when it changes', () => {
    expect(getAppUpdateChange({
      upgrade_available: true,
      version: '1.5.0',
      latest_version: '1.6.0',
      human_version: '1.132.3_1.5.0',
      latest_app_version: '1.133.0',
      metadata: { app_version: '1.132.3' },
    } as App)).toEqual({ kind: AppUpdateKind.AppVersion, from: '1.132.3', to: '1.133.0' });
  });

  it('reports the revision when only the revision changes', () => {
    expect(getAppUpdateChange({
      upgrade_available: true,
      version: '1.5.10',
      latest_version: '1.5.12',
      human_version: '12.4_1.5.10',
      latest_app_version: '12.4',
      metadata: { app_version: '12.4' },
    } as App)).toEqual({ kind: AppUpdateKind.Revision, from: '1.5.10', to: '1.5.12' });
  });

  it('reports the revision rather than an unchanged app version', () => {
    // The human version disagrees with the metadata, so the version check sees a change the label would not.
    expect(getAppUpdateChange({
      upgrade_available: true,
      version: '1.5.10',
      latest_version: '1.5.12',
      human_version: '12.3',
      latest_app_version: '12.4',
      metadata: { app_version: '12.4' },
    } as App)).toEqual({ kind: AppUpdateKind.Revision, from: '1.5.10', to: '1.5.12' });
  });

  it('reports a new image for a custom app, which has no catalog version', () => {
    expect(getAppUpdateChange({
      upgrade_available: true,
      custom_app: true,
      image_updates_available: true,
      version: '1.0.0',
      latest_version: null,
      metadata: { app_version: 'custom' },
    } as unknown as App)).toEqual({ kind: AppUpdateKind.Image });
  });

  it('reports a new image for ix-app when its revision stays', () => {
    expect(getAppUpdateChange({
      upgrade_available: true,
      image_updates_available: true,
      version: '1.2.0',
      latest_version: '1.2.0',
      latest_app_version: '1.0.0',
      human_version: '1.0.0_1.2.0',
      metadata: { app_version: '1.0.0', name: 'ix-app' },
    } as App)).toEqual({ kind: AppUpdateKind.Image });
  });
});
