import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { Store } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import {
  TnAutocompleteHarness, TnCheckboxHarness, TnInputHarness, TnSelectHarness,
} from '@truenas/ui-components';
import { isEqual } from 'lodash-es';
import { Observable, of } from 'rxjs';
import { mockWindow } from 'app/core/testing/utils/mock-window.utils';
import { WINDOW } from 'app/helpers/window.helper';
import { Option } from 'app/interfaces/option.interface';
import { Preferences } from 'app/interfaces/preferences.interface';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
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
    imports: [
      ReactiveFormsModule,
    ],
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

  const getSelect = (name: string): Promise<TnSelectHarness> => loader.getHarness(
    TnSelectHarness.with({ selector: `[formControlName="${name}"]` }),
  );
  let closedSpy: jest.Mock;

  const hasSelect = async (name: string): Promise<boolean> => (await loader.getAllHarnesses(
    TnSelectHarness.with({ selector: `[formControlName="${name}"]` }),
  )).length > 0;

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    closedSpy = jest.fn();
    spectator.component.closed.subscribe(closedSpy);
  });

  it('shows current preferences values', async () => {
    const syncCheckbox = await loader.getHarness(TnCheckboxHarness);
    const themeSelect = await getSelect('theme');
    const timeoutInput = await loader.getHarness(
      TnInputHarness.with({ selector: '[formControlName="token_lifetime"]' }),
    );
    const languageAutocomplete = await loader.getHarness(TnAutocompleteHarness);
    const dateFormatSelect = await getSelect('date_format');
    const timeFormatSelect = await getSelect('time_format');

    expect(await syncCheckbox.isChecked()).toBe(false);
    expect(await themeSelect.getDisplayText()).toBe('Dark');
    expect(await timeoutInput.getValue()).toBe('10');
    expect(await languageAutocomplete.getInputValue()).toBe('English (en)');
    expect(await dateFormatSelect.getDisplayText()).toBe('2021-10-16');
    expect(await timeFormatSelect.getDisplayText()).toBe('16:22:14 (24 Hours)');
  });

  it('spells out a Session Timeout of an hour or more as a readable duration', async () => {
    expect(spectator.query('.tn-form-field-hint')).not.toExist();

    await (
      await loader.getHarness(TnInputHarness.with({ selector: '[formControlName="token_lifetime"]' }))
    ).setValue('1530');
    expect(spectator.query('.tn-form-field-hint')).toHaveText('1 day 1 hour 30 minutes');
  });

  describe('lifetime saved in seconds before the field moved to minutes', () => {
    const getTimeoutInput = (): Promise<TnInputHarness> => loader.getHarness(
      TnInputHarness.with({ selector: '[formControlName="token_lifetime"]' }),
    );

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
    const timeoutInput = await loader.getHarness(
      TnInputHarness.with({ selector: '[formControlName="token_lifetime"]' }),
    );
    await timeoutInput.setValue('120');

    store$.overrideSelector(selectPreferences, {
      lifetime: 600, userTheme: 'ix-blue', language: 'en', dateFormat: 'yyyy-MM-dd', timeFormat: 'HH:mm:ss',
    } as Preferences);
    store$.refreshState();
    spectator.detectChanges();

    expect(await timeoutInput.getValue()).toBe('120');
    // A field the user has not touched still follows the reload.
    expect(await (await getSelect('theme')).getDisplayText()).toBe('Blue');

    spectator.component.submit();

    expect(store$.dispatch).toHaveBeenCalledWith(lifetimeTokenUpdated({ lifetime: 7200 }));
  });

  it('dispatches themeChangedInGuiForm when theme is changed', async () => {
    const store$ = spectator.inject(Store);
    jest.spyOn(store$, 'dispatch');

    const themeSelect = await getSelect('theme');
    await themeSelect.selectOption('Dracula');

    expect(store$.dispatch).toHaveBeenCalledWith(themeChangedInGuiForm({ theme: 'dracula' }));
  });

  it('dispatches all preference actions when save is pressed', async () => {
    const store$ = spectator.inject(Store);
    jest.spyOn(store$, 'dispatch');

    await (await getSelect('theme')).selectOption('Blue');
    await (
      await loader.getHarness(TnInputHarness.with({ selector: '[formControlName="token_lifetime"]' }))
    ).setValue('2');
    const languageAutocomplete = await loader.getHarness(TnAutocompleteHarness);
    await languageAutocomplete.setInputValue('French');
    await languageAutocomplete.selectOption('French (fr)');
    await (await getSelect('date_format')).selectOption('October 16, 2021');
    await (await getSelect('time_format')).selectOption('04:22:14 PM');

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

    await (await getSelect('date_format')).selectOption('October 16, 2021');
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

    expect(await hasSelect('lightTheme')).toBe(true);
    expect(await hasSelect('darkTheme')).toBe(true);
    expect(await hasSelect('theme')).toBe(false);
  });

  it('dispatches preview theme during editing and stops after save', async () => {
    const store$ = spectator.inject(Store);
    jest.spyOn(store$, 'dispatch');

    const themeSelect = await getSelect('theme');
    await themeSelect.selectOption('Dracula');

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
    await (await getSelect('lightTheme')).selectOption('Blue');
    await (await getSelect('darkTheme')).selectOption('Dracula');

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
