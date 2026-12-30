import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { Store } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { TnAutocompleteHarness, TnCheckboxHarness } from '@truenas/ui-components';
import { isEqual } from 'lodash-es';
import { Observable, of } from 'rxjs';
import { mockWindow } from 'app/core/testing/utils/mock-window.utils';
import { WINDOW } from 'app/helpers/window.helper';
import { Option } from 'app/interfaces/option.interface';
import { Preferences } from 'app/interfaces/preferences.interface';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { LanguageService } from 'app/modules/language/language.service';
import { LocaleService } from 'app/modules/language/locale.service';
import { PreferencesFormComponent } from 'app/modules/layout/topbar/user-menu/preferences-form/preferences-form.component';
import { ThemeService } from 'app/modules/theme/theme.service';
import { SystemGeneralService } from 'app/services/system-general.service';
import {
  guiFormSubmitted, lifetimeTokenUpdated, localizationFormSubmitted, themeChangedInGuiForm,
} from 'app/store/preferences/preferences.actions';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';
import { selectGeneralConfig } from 'app/store/system-config/system-config.selectors';

describe('PreferencesFormComponent', () => {
  let spectator: Spectator<PreferencesFormComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: PreferencesFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      provideMockStore({
        selectors: [{
          selector: selectPreferences,
          value: {
            lifetime: 600,
            userTheme: 'ix-dark',
            language: 'en',
            dateFormat: 'yyyy-MM-dd',
            timeFormat: 'HH:mm:ss',
          } as Preferences,
        }, {
          selector: selectGeneralConfig,
          value: { timezone: 'America/New_York' },
        }],
      }),
      mockProvider(ThemeService, {
        allThemes: [
          { name: 'ix-dark', label: 'Dark', bg2: '#282828' },
          { name: 'ix-blue', label: 'Blue', bg2: '#ffffff' },
          { name: 'dracula', label: 'Dracula', bg2: '#282a36' },
        ],
        isDarkTheme: jest.fn((name: string) => name !== 'ix-blue'),
        findTheme: jest.fn((name: string) => ({ name })),
        updateThemeInLocalStorage: jest.fn(),
      }),
      mockProvider(SystemGeneralService, {
        languageOptions(): Observable<Option[]> {
          return of([
            { value: 'en', label: 'English (en)' },
            { value: 'fr', label: 'French (fr)' },
          ]);
        },
      }),
      mockProvider(LocaleService, {
        getDateFormatOptions: () => [
          { label: '2021-10-16', value: 'yyyy-MM-dd' },
          { label: 'October 16, 2021', value: 'MMMM d, yyyy' },
        ],
        getTimeFormatOptions: () => [
          { label: '16:22:14 (24 Hours)', value: 'HH:mm:ss' },
          { label: '04:22:14 PM', value: 'hh:mm:ss aa' },
        ],
      }),
      mockProvider(LanguageService),
      mockWindow({
        localStorage: {
          setItem: jest.fn(),
        },
        matchMedia: jest.fn().mockReturnValue({
          matches: false,
          addEventListener: jest.fn(),
          removeEventListener: jest.fn(),
        }),
      }),
    ],
  });

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  let closedSpy: jest.Mock;

  const hasField = async (label: string): Promise<boolean> => (await loader.getAllHarnesses(
    TnFormControlHarness.with({ label }),
  )).length > 0;

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    closedSpy = jest.fn();
    spectator.component.closed.subscribe(closedSpy);
  });

  it('shows current preferences values', async () => {
    const syncCheckbox = await loader.getHarness(TnCheckboxHarness);
    const themeSelect = await getField('Theme');
    const timeoutInput = await getField('Session Timeout (minutes)');
    const languageAutocomplete = await loader.getHarness(TnAutocompleteHarness);
    const dateFormatSelect = await getField('Date Format');
    const timeFormatSelect = await getField('Time Format');

    expect(await syncCheckbox.isChecked()).toBe(false);
    expect(await themeSelect.getValue()).toBe('Dark');
    expect(await timeoutInput.getValue()).toBe('10');
    expect(await languageAutocomplete.getInputValue()).toBe('English (en)');
    expect(await dateFormatSelect.getValue()).toBe('2021-10-16');
    expect(await timeFormatSelect.getValue()).toBe('16:22:14 (24 Hours)');
  });

  it('spells out a Session Timeout of an hour or more as a readable duration', async () => {
    expect(spectator.query('.tn-form-field-hint')).not.toExist();

    await (await getField('Session Timeout (minutes)')).setValue('1530');
    expect(spectator.query('.tn-form-field-hint')).toHaveText('1 day 1 hour 30 minutes');
  });

  describe('lifetime saved in seconds before the field moved to minutes', () => {
    const getTimeoutInput = (): Promise<TnFormControlHarness> => getField('Session Timeout (minutes)');

    beforeEach(() => {
      const store$ = spectator.inject(MockStore);
      store$.overrideSelector(selectPreferences, { lifetime: 30, userTheme: 'ix-dark', language: 'en' } as Preferences);
      store$.refreshState();
      spectator.detectChanges();
    });

    it('shows the exact stored value and keeps it when the field is not edited', async () => {
      const store$ = spectator.inject(Store);
      jest.spyOn(store$, 'dispatch');

      expect(await (await getTimeoutInput()).getValue()).toBe('1');
      expect(spectator.query('.tn-form-field-hint')).toHaveText('Currently 30 seconds');

      spectator.component.submit();

      expect(store$.dispatch).toHaveBeenCalledWith(lifetimeTokenUpdated({ lifetime: 30 }));
    });

    it('saves whole minutes once the field is edited', async () => {
      const store$ = spectator.inject(Store);
      jest.spyOn(store$, 'dispatch');

      await (await getTimeoutInput()).setValue('5');
      expect(spectator.query('.tn-form-field-hint')).not.toExist();

      spectator.component.submit();

      expect(store$.dispatch).toHaveBeenCalledWith(lifetimeTokenUpdated({ lifetime: 300 }));
    });
  });

  it('keeps a typed Session Timeout when the preferences reload while the form is open', async () => {
    const store$ = spectator.inject(MockStore);
    jest.spyOn(store$, 'dispatch');
    const timeoutInput = await getField('Session Timeout (minutes)');
    await timeoutInput.setValue('120');

    store$.overrideSelector(selectPreferences, {
      lifetime: 600, userTheme: 'ix-blue', language: 'en', dateFormat: 'yyyy-MM-dd', timeFormat: 'HH:mm:ss',
    } as Preferences);
    store$.refreshState();
    spectator.detectChanges();

    expect(await timeoutInput.getValue()).toBe('120');
    // A field the user has not touched still follows the reload.
    expect(await (await getField('Theme')).getValue()).toBe('Blue');

    spectator.component.submit();

    expect(store$.dispatch).toHaveBeenCalledWith(lifetimeTokenUpdated({ lifetime: 7200 }));
  });

  it('keeps a picked theme when the preferences reload after switching to Sync Theme With OS', async () => {
    const store$ = spectator.inject(MockStore);
    await (await getField('Theme')).setValue('Dracula');
    const syncCheckbox = await loader.getHarness(TnCheckboxHarness);
    await syncCheckbox.check();

    store$.overrideSelector(selectPreferences, {
      lifetime: 600, userTheme: 'ix-blue', language: 'en', dateFormat: 'yyyy-MM-dd', timeFormat: 'HH:mm:ss',
    } as Preferences);
    store$.refreshState();
    spectator.detectChanges();
    await syncCheckbox.uncheck();

    expect(await (await getField('Theme')).getValue()).toBe('Dracula');
  });

  it('opens with an empty Theme to pick when the stored preferences have none', async () => {
    const store$ = spectator.inject(MockStore);
    // The store keeps the account's blob as it is, without merging defaults into it.
    store$.overrideSelector(selectPreferences, {} as Preferences);
    store$.refreshState();
    spectator.detectChanges();

    expect(spectator.component.canSubmit()).toBe(false);

    await (await getField('Theme')).setValue('Dracula');
    expect(await (await getField('Theme')).getValue()).toBe('Dracula');
    expect(spectator.component.canSubmit()).toBe(true);
  });

  it('blocks saving a Session Timeout outside the allowed range', async () => {
    const timeout = await getField('Session Timeout (minutes)');

    await timeout.setValue('0');
    expect(await timeout.getErrorMessage()).toBe('Minimum value is 1');
    expect(spectator.component.canSubmit()).toBe(false);

    await timeout.setValue('5');
    expect(spectator.component.canSubmit()).toBe(true);
  });

  it('dispatches themeChangedInGuiForm when theme is changed', async () => {
    const store$ = spectator.inject(Store);
    jest.spyOn(store$, 'dispatch');

    const themeSelect = await getField('Theme');
    await themeSelect.setValue('Dracula');

    expect(store$.dispatch).toHaveBeenCalledWith(themeChangedInGuiForm({ theme: 'dracula' }));
  });

  it('dispatches all preference actions when save is pressed', async () => {
    const store$ = spectator.inject(Store);
    jest.spyOn(store$, 'dispatch');

    await (await getField('Theme')).setValue('Blue');
    await (await getField('Session Timeout (minutes)')).setValue('2');
    const languageAutocomplete = await loader.getHarness(TnAutocompleteHarness);
    await languageAutocomplete.setInputValue('French');
    await languageAutocomplete.selectOption('French (fr)');
    await (await getField('Date Format')).setValue('October 16, 2021');
    await (await getField('Time Format')).setValue('04:22:14 PM');

    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
    spectator.component.submit();

    expect(store$.dispatch).toHaveBeenCalledWith(lifetimeTokenUpdated({ lifetime: 120 }));
    expect(store$.dispatch).toHaveBeenCalledWith(guiFormSubmitted({
      theme: 'ix-blue',
      syncThemeWithOS: false,
      lightTheme: 'ix-blue',
      darkTheme: 'ix-dark',
    }));
    expect(store$.dispatch).toHaveBeenCalledWith(localizationFormSubmitted({
      dateFormat: 'MMMM d, yyyy',
      timeFormat: 'hh:mm:ss aa',
      language: 'fr',
    }));
    expect(spectator.inject(ThemeService).updateThemeInLocalStorage).toHaveBeenCalled();
    expect(spectator.inject(LanguageService).setLanguage).toHaveBeenCalledWith('fr');
    expect(closedSpy).toHaveBeenCalledWith(true);
  });

  it('stores the date format before announcing it, so dates already on screen re-render in it', async () => {
    const dispatch = jest.spyOn(spectator.inject(Store), 'dispatch');
    const setItem = jest.mocked(spectator.inject<Window>(WINDOW).localStorage.setItem);
    setItem.mockClear();
    const announced = localizationFormSubmitted({
      dateFormat: 'MMMM d, yyyy',
      timeFormat: 'HH:mm:ss',
      language: 'en',
    });

    await (await getField('Date Format')).setValue('October 16, 2021');
    spectator.component.submit();

    expect(setItem).toHaveBeenCalledWith('dateFormat', 'MMMM d, yyyy');
    expect(dispatch).toHaveBeenCalledWith(announced);
    const storedAt = setItem.mock.invocationCallOrder[
      setItem.mock.calls.findIndex(([key]) => key === 'dateFormat')
    ];
    const announcedAt = dispatch.mock.invocationCallOrder[
      dispatch.mock.calls.findIndex(([action]) => isEqual(action, announced))
    ];
    expect(storedAt).toBeLessThan(announcedAt);
  });

  it('shows Light Theme and Dark Theme dropdowns when Sync Theme With OS is checked', async () => {
    const syncCheckbox = await loader.getHarness(TnCheckboxHarness);
    await syncCheckbox.check();

    expect(await hasField('Light Theme')).toBe(true);
    expect(await hasField('Dark Theme')).toBe(true);
    expect(await hasField('Theme')).toBe(false);
  });

  it('dispatches preview theme during editing and stops after save', async () => {
    const store$ = spectator.inject(Store);
    jest.spyOn(store$, 'dispatch');

    const themeSelect = await getField('Theme');
    await themeSelect.setValue('Dracula');

    expect(store$.dispatch).toHaveBeenCalledWith(themeChangedInGuiForm({ theme: 'dracula' }));

    jest.clearAllMocks();

    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
    spectator.component.submit();

    expect(store$.dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: themeChangedInGuiForm.type }),
    );
  });

  it('dispatches guiFormSubmitted with sync fields when saving with OS sync enabled', async () => {
    const store$ = spectator.inject(Store);
    jest.spyOn(store$, 'dispatch');

    const syncCheckbox = await loader.getHarness(TnCheckboxHarness);
    await syncCheckbox.check();
    await (await getField('Light Theme')).setValue('Blue');
    await (await getField('Dark Theme')).setValue('Dracula');

    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
    spectator.component.submit();

    expect(store$.dispatch).toHaveBeenCalledWith(guiFormSubmitted({
      theme: 'ix-dark',
      syncThemeWithOS: true,
      lightTheme: 'ix-blue',
      darkTheme: 'dracula',
    }));
  });
});
