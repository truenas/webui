import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { FormsModule } from '@angular/forms';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { BasicSearchHarness } from 'app/modules/forms/search-input/components/basic-search/basic-search.harness';

describe('BasicSearchComponent', () => {
  let spectator: Spectator<BasicSearchComponent>;
  let searchHarness: BasicSearchHarness;
  let queryChange: jest.Mock;
  const createComponent = createComponentFactory({
    component: BasicSearchComponent,
    imports: [
      FormsModule,
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    queryChange = jest.fn();
    spectator.component.query.subscribe(queryChange);
    jest.spyOn(spectator.component.switchToAdvanced, 'emit');
    searchHarness = await TestbedHarnessEnvironment.harnessForFixture(spectator.fixture, BasicSearchHarness);
  });

  it('emits (queryChange) when user types in the field', async () => {
    await searchHarness.setValue('test');

    expect(queryChange).toHaveBeenCalledWith('test');
  });

  it('resets the field when the clear action is pressed', async () => {
    spectator.setInput('query', 'test');
    await searchHarness.clearInput();

    expect(await searchHarness.getValue()).toBe('');
    expect(queryChange).toHaveBeenCalledWith('');
  });

  describe('autoFocus', () => {
    it('focuses the input after render by default', () => {
      expect(document.activeElement).toBe(spectator.query('input'));
    });

    it('leaves focus where it is when [autoFocus] is false', () => {
      (document.activeElement as HTMLElement).blur();
      const unfocused = createComponent({ props: { autoFocus: false } });

      expect(document.activeElement).not.toBe(unfocused.query('input'));
    });
  });

  describe('allowAdvanced', () => {
    it('shows a link to Switch To Advanced when [allowAdvanced] is true', async () => {
      expect(await searchHarness.getSwitchLink()).toBeNull();

      spectator.setInput('allowAdvanced', true);

      expect(await searchHarness.getSwitchLink()).not.toBeNull();
    });

    it('emits (switchToAdvanced) when Switch To Advanced is pressed', async () => {
      spectator.setInput('allowAdvanced', true);

      expect(await (await searchHarness.getSwitchLink())!.text()).toBe('Advanced');
      await searchHarness.clickSwitchToAdvanced();

      expect(spectator.component.switchToAdvanced.emit).toHaveBeenCalled();
    });
  });

  describe('accessibility', () => {
    it('exposes an accessible clear action when the field has a value', async () => {
      spectator.setInput('query', 'test');

      expect(await (await searchHarness.getInput()).hasSuffixAction()).toBe(true);
      // Reachable as a button named "Clear search", not just as some clickable icon.
      expect(await searchHarness.getClearAction()).not.toBeNull();
    });

    it('hides the clear action when the field is empty', async () => {
      expect(await (await searchHarness.getInput()).hasSuffixAction()).toBe(false);
      expect(await searchHarness.getClearAction()).toBeNull();
    });
  });
});
