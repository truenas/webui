import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createHostFactory, SpectatorHost } from '@ngneat/spectator/jest';
import { TnButtonHarness } from '@truenas/ui-components';
import { CardExpandCollapseComponent } from 'app/modules/card-expand-collapse/card-expand-collapse.component';

describe('CardExpandCollapseComponent', () => {
  let spectator: SpectatorHost<CardExpandCollapseComponent>;
  let loader: HarnessLoader;

  const createHost = createHostFactory({
    component: CardExpandCollapseComponent,
  });

  function contentWrapper(): HTMLElement {
    return spectator.query<HTMLElement>('.content-wrapper')!;
  }

  function expectCollapsed(): void {
    expect(contentWrapper().querySelector('.gradient')).toExist();
    expect(contentWrapper().querySelector('.more-less')).not.toExist();
    expect(contentWrapper().nextElementSibling).toHaveClass('more-less');
    expect(contentWrapper().style.maxHeight).toBe('100px');
  }

  beforeEach(async () => {
    spectator = createHost(`
      <ix-card-expand-collapse [maxHeight]="100">
        <p>Projected content</p>
      </ix-card-expand-collapse>
    `);
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await spectator.fixture.whenStable();
  });

  it('projects its content', () => {
    expect(contentWrapper()).toHaveText('Projected content');
  });

  it('fades the clipped content and shows View More on its own row below it', async () => {
    expectCollapsed();
    expect(await loader.getHarness(TnButtonHarness.with({ label: 'View More' }))).toBeTruthy();
  });

  it('expands and collapses again', async () => {
    await (await loader.getHarness(TnButtonHarness.with({ label: 'View More' }))).click();

    expect(spectator.query('.gradient')).not.toExist();
    expect(contentWrapper().style.maxHeight).toBe('none');

    await (await loader.getHarness(TnButtonHarness.with({ label: 'Collapse' }))).click();

    expectCollapsed();
    expect(await loader.getHarness(TnButtonHarness.with({ label: 'View More' }))).toBeTruthy();
  });
});
