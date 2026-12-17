import { ComponentHarness } from '@angular/cdk/testing';

export class AppBulkUpdateHarness extends ComponentHarness {
  static readonly hostSelector = 'ix-app-bulk-update';

  private getUpdateTargets = this.locatorForAll('.update-target');

  /** What each row's header says the update installs, in the order of the rows. */
  async getUpdateTargetTexts(): Promise<string[]> {
    const targets = await this.getUpdateTargets();
    return Promise.all(targets.map(async (target) => (await target.text()).trim()));
  }
}
