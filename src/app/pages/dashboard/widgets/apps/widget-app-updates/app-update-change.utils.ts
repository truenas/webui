import { App } from 'app/interfaces/app.interface';
import { analyzeVersionChange } from 'app/pages/apps/utils/version-comparison.utils';
import { resolveAppVersion } from 'app/pages/apps/utils/version-formatting.utils';

export enum AppUpdateKind {
  AppVersion = 'app-version',
  Revision = 'revision',
  Image = 'image',
}

export type AppUpdateChange
  = | { kind: AppUpdateKind.AppVersion | AppUpdateKind.Revision; from: string; to: string }
    | { kind: AppUpdateKind.Image };

/**
 * What an app's update changes, as the Installed Apps update cell describes it: the app version when it
 * changes, otherwise the catalog revision. A custom app has no catalog version, and ix-app can be offered
 * a newer image while its revision stays put, so either is an image update for the same tag.
 */
export function getAppUpdateChange(app: App): AppUpdateChange {
  const change = analyzeVersionChange(app);
  if (!app.latest_version || !change.hasRevisionChange) {
    return { kind: AppUpdateKind.Image };
  }

  const currentAppVersion = resolveAppVersion({
    appVersion: app.metadata?.app_version,
    humanVersion: app.human_version,
    libraryVersion: app.version,
  });
  // Never "12.4 → 12.4": when the app version stays, the revision is what changes.
  if (change.hasAppVersionChange && app.latest_app_version && app.latest_app_version !== currentAppVersion) {
    return { kind: AppUpdateKind.AppVersion, from: currentAppVersion, to: app.latest_app_version };
  }

  return { kind: AppUpdateKind.Revision, from: app.version, to: app.latest_version };
}
