import { ComponentHarness, TestElement } from '@angular/cdk/testing';
import { TnButtonHarness } from '@truenas/ui-components';

/** Text with its runs of whitespace collapsed as the browser renders them. */
function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export class WidgetAppUpdatesHarness extends ComponentHarness {
  static readonly hostSelector = 'ix-widget-app-updates';

  async getStatus(): Promise<string | null> {
    const status = await this.locatorForOptional('.status')();
    return status ? collapse(await status.text()) : null;
  }

  /** Each row's app name and the change it shows. */
  async getRows(): Promise<{ name: string; change: string }[]> {
    const rows = await this.locatorForAll('.rows .row')();
    return Promise.all(rows.map(async (row) => ({
      name: collapse(await row.text({ exclude: '.change, .row-update, .avatar' })),
      change: collapse(await row.text({ exclude: '.app-name, .row-update, .avatar' })),
    })));
  }

  /** Each row's icon URL, in row order. */
  async getRowIcons(): Promise<(string | null)[]> {
    const icons = await this.locatorForAll('.rows .row .avatar img')();
    return Promise.all(icons.map((icon) => icon.getProperty<string>('src')));
  }

  async getMore(): Promise<string | null> {
    const more = await this.locatorForOptional('.more')();
    return more ? collapse(await more.text()) : null;
  }

  async getMessage(): Promise<string | null> {
    const message = await this.locatorForOptional('.message')();
    return message ? collapse(await message.text()) : null;
  }

  async getSummary(): Promise<string | null> {
    const summary = await this.locatorForOptional('.summary')();
    return summary ? collapse(await summary.text()) : null;
  }

  async isLoading(): Promise<boolean> {
    return (await this.locatorForAll('ngx-skeleton-loader')()).length > 0;
  }

  async getUpdateAllButton(): Promise<TnButtonHarness | null> {
    return this.locatorForOptional(TnButtonHarness.with({ label: 'Update All' }))();
  }

  /** Each row's Update, in row order. */
  async getUpdateButtons(): Promise<TestElement[]> {
    return this.locatorForAll('button.row-update')();
  }

  /** The labels of the buttons the role lock has wrapped in a "missing permissions" placeholder. */
  async getLockedButtonLabels(): Promise<string[]> {
    const buttons = await this.locatorForAll(
      'ix-missing-access-wrapper button.row-update',
      'ix-missing-access-wrapper tn-button',
    )();
    return Promise.all(buttons.map(async (button) => collapse(await button.text())));
  }
}
