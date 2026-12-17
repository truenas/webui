import { ComponentHarness, TestElement } from '@angular/cdk/testing';

export class AppBulkUpdateHarness extends ComponentHarness {
  static readonly hostSelector = 'ix-app-bulk-update';

  private getUpdateTargets = this.locatorForAll('.update-target');
  private getVersionRows = this.locatorForAll('.version-row');

  /** What each row's header shows the update installs, in the order of the rows. */
  async getUpdateTargetTexts(): Promise<string[]> {
    return this.getUpdateTargetTextsExcluding('.sr-only');
  }

  /** What a screen reader announces for each row's update target, in the order of the rows. */
  async getUpdateTargetSpokenTexts(): Promise<string[]> {
    return this.getUpdateTargetTextsExcluding('[aria-hidden="true"]');
  }

  /** What a screen reader announces for each version row in the expanded rows. */
  async getVersionRowSpokenTexts(): Promise<string[]> {
    const rows = await this.getVersionRows();
    return Promise.all(rows.map((row) => this.getTextExcluding(row, '[aria-hidden="true"]')));
  }

  private async getUpdateTargetTextsExcluding(exclude: string): Promise<string[]> {
    const targets = await this.getUpdateTargets();
    return Promise.all(targets.map((target) => this.getTextExcluding(target, exclude)));
  }

  private async getTextExcluding(element: TestElement, exclude: string): Promise<string> {
    return (await element.text({ exclude })).replace(/\s+/g, ' ').trim();
  }
}
