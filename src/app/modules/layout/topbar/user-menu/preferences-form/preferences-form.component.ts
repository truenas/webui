import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  form, max, min, required,
} from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnAutocompleteComponent,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
  TnSelectOption,
} from '@truenas/ui-components';
import { formatDuration } from 'date-fns';
import { pickBy } from 'lodash-es';
import { defer, of } from 'rxjs';
import { secondsToDuration } from 'app/helpers/time.helpers';
import { WINDOW } from 'app/helpers/window.helper';
import { Option } from 'app/interfaces/option.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { LanguageService } from 'app/modules/language/language.service';
import { LocaleService } from 'app/modules/language/locale.service';
import { ThemeService } from 'app/modules/theme/theme.service';
import { translateOptions } from 'app/modules/translate/translate.helper';
import { SystemGeneralService } from 'app/services/system-general.service';
import { AppState } from 'app/store';
import {
  defaultPreferences, maxSessionLifetime, minSessionLifetime,
} from 'app/store/preferences/default-preferences.constant';
import { guiFormSubmitted, lifetimeTokenUpdated,
  localizationFormSubmitted, themeChangedInGuiForm } from 'app/store/preferences/preferences.actions';
import { waitForPreferences } from 'app/store/preferences/preferences.selectors';
import { waitForGeneralConfig } from 'app/store/system-config/system-config.selectors';

// Lifetimes saved before the field moved to minutes may not be whole minutes; never drop below 1.
function secondsToMinutes(seconds: number): number {
  return Math.max(1, Math.round(seconds / 60));
}

interface PreferencesFormModel {
  theme: string;
  syncThemeWithOS: boolean;
  lightTheme: string;
  darkTheme: string;
  language: string;
  date_format: string;
  time_format: string;
  /** Edited in minutes; the stored preference (and AuthService) stays in seconds. */
  token_lifetime: number | null;
}

@Component({
  selector: 'ix-preferences-form',
  templateUrl: './preferences-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TnInputComponent,
    TnAutocompleteComponent,
    TranslateModule,
  ],
})
export class PreferencesFormComponent extends IxFormHostForm<boolean, PreferencesFormModel> implements OnInit {
  private store$ = inject<Store<AppState>>(Store);
  private translate = inject(TranslateService);
  private themeService = inject(ThemeService);
  private localeService = inject(LocaleService);
  private langService = inject(LanguageService);
  private sysGeneralService = inject(SystemGeneralService);
  private window = inject<Window>(WINDOW);
  private destroyRef = inject(DestroyRef);

  // The stored lifetime in seconds. Values saved before the field moved to minutes may not be
  // whole minutes (e.g. 30 or 305); they are kept as-is unless the user edits the field.
  private storedLifetime = signal(defaultPreferences.lifetime);

  private readonly model = signal<PreferencesFormModel>({
    theme: '',
    syncThemeWithOS: false,
    lightTheme: '',
    darkTheme: '',
    language: '',
    date_format: '',
    time_format: '',
    token_lifetime: secondsToMinutes(defaultPreferences.lifetime),
  });

  protected readonly form = form(this.model, (path) => {
    // The selects of the other sync mode are not `hidden()`: a hidden field reads as untouched, so
    // a preferences reload would overwrite a theme the user picked before switching modes.
    required(path.theme, { when: ({ valueOf }) => !valueOf(path.syncThemeWithOS) });
    required(path.lightTheme, { when: ({ valueOf }) => valueOf(path.syncThemeWithOS) });
    required(path.darkTheme, { when: ({ valueOf }) => valueOf(path.syncThemeWithOS) });
    required(path.language);
    required(path.token_lifetime);
    min(path.token_lifetime, Math.ceil(minSessionLifetime / 60));
    max(path.token_lifetime, Math.floor(maxSessionLifetime / 60));
  });

  private readonly isOsDark = signal(false);

  private readonly effectiveTheme = computed(() => {
    const values = this.model();
    if (!values.syncThemeWithOS) {
      return values.theme;
    }
    return this.isOsDark() ? values.darkTheme : values.lightTheme;
  });

  /** Shows the picked theme right away; stopped on save, so nothing previews over the saved theme. */
  private readonly themePreview = effect(() => {
    const theme = this.effectiveTheme();
    // Empty until the preferences have loaded.
    if (theme) {
      untracked(() => this.store$.dispatch(themeChangedInGuiForm({ theme })));
    }
  });

  protected sessionTimeoutHint = computed(() => {
    const minutes = Number(this.model().token_lifetime);
    if (this.keepsStoredLifetime()) {
      return this.translate.instant('Currently {duration}', {
        duration: formatDuration(secondsToDuration(this.storedLifetime())),
      });
    }
    // Long timeouts are easier to read as hours/days ("1440" → "1 day").
    return Number.isInteger(minutes) && minutes >= 60 ? formatDuration(secondsToDuration(minutes * 60)) : '';
  });

  protected readonly InputType = InputType;

  // tn-select renders labels verbatim, so pre-translate them (the legacy select piped
  // every option label through translate at render).
  protected lightThemeOptions: TnSelectOption[] = translateOptions(
    this.translate,
    this.themeService.allThemes
      .filter((theme) => !this.themeService.isDarkTheme(theme.name))
      .map((theme) => ({ label: theme.label, value: theme.name })),
  );

  protected darkThemeOptions: TnSelectOption[] = translateOptions(
    this.translate,
    this.themeService.allThemes
      .filter((theme) => this.themeService.isDarkTheme(theme.name))
      .map((theme) => ({ label: theme.label, value: theme.name })),
  );

  protected themeOptions: TnSelectOption[] = translateOptions(
    this.translate,
    this.themeService.allThemes.map((theme) => ({ label: theme.label, value: theme.name })),
  );

  protected languageOptions = toSignal(
    this.sysGeneralService.languageOptions(true),
    { initialValue: [] as Option[] },
  );

  protected dateFormatOptions = signal<TnSelectOption[]>([]);
  protected timeFormatOptions = signal<TnSelectOption[]>([]);

  constructor() {
    super();
    this.trackOsTheme();
  }

  ngOnInit(): void {
    this.store$.pipe(waitForGeneralConfig, takeUntilDestroyed(this.destroyRef)).subscribe((config) => {
      this.setTimeOptions(config.timezone);
    });

    this.store$.pipe(waitForPreferences, takeUntilDestroyed(this.destroyRef)).subscribe((preferences) => {
      this.storedLifetime.set(preferences.lifetime || defaultPreferences.lifetime);
      // Preferences reload while the form is open (Advanced Settings refreshes them as it opens), and
      // a reload must not undo what the user has already typed: only untouched fields follow it.
      const loaded: PreferencesFormModel = {
        theme: preferences.userTheme ?? '',
        syncThemeWithOS: preferences.syncThemeWithOS ?? false,
        lightTheme: preferences.lightTheme ?? defaultPreferences.lightTheme,
        darkTheme: preferences.darkTheme ?? defaultPreferences.darkTheme,
        language: preferences.language || defaultPreferences.language,
        date_format: preferences.dateFormat || defaultPreferences.dateFormat,
        time_format: preferences.timeFormat || defaultPreferences.timeFormat,
        token_lifetime: secondsToMinutes(this.storedLifetime()),
      };
      this.model.update((model) => ({
        ...model,
        ...pickBy(loaded, (_, name) => !this.form[name as keyof PreferencesFormModel]().dirty()),
      }));
    });
  }

  // Saving here is a set of synchronous store dispatches, not a request — `defer` keeps them on
  // the wrapper's submit path so the snackbar and close still hang off the same lifecycle.
  protected handleSubmit = (): SubmitResult => ({
    request$: defer(() => {
      this.applyPreferences();
      return of(true);
    }),
    successMessage: this.translate.instant('Preferences saved'),
  });

  private applyPreferences(): void {
    const values = this.model();

    this.themePreview.destroy();
    this.store$.dispatch(lifetimeTokenUpdated({
      lifetime: this.keepsStoredLifetime() ? this.storedLifetime() : Number(values.token_lifetime) * 60,
    }));
    this.store$.dispatch(guiFormSubmitted({
      theme: values.theme,
      syncThemeWithOS: values.syncThemeWithOS,
      lightTheme: values.lightTheme,
      darkTheme: values.darkTheme,
    }));
    this.themeService.updateThemeInLocalStorage(this.themeService.findTheme(this.effectiveTheme()));

    // Stored before the action is dispatched: `FormatDateTimePipe` re-reads these keys when it sees
    // `localizationFormSubmitted`, and the dispatch reaches it synchronously.
    this.window.localStorage.setItem('language', values.language);
    this.window.localStorage.setItem('dateFormat', values.date_format);
    this.window.localStorage.setItem('timeFormat', values.time_format);
    this.store$.dispatch(localizationFormSubmitted({
      dateFormat: values.date_format,
      timeFormat: values.time_format,
      language: values.language,
    }));
    this.langService.setLanguage(values.language);
  }

  private keepsStoredLifetime(): boolean {
    return this.storedLifetime() % 60 !== 0 && !this.form.token_lifetime().dirty();
  }

  private setTimeOptions(tz: string): void {
    this.dateFormatOptions.set(this.localeService.getDateFormatOptions(tz));
    this.timeFormatOptions.set(this.localeService.getTimeFormatOptions(tz));
  }

  private trackOsTheme(): void {
    const mediaQuery = this.window.matchMedia('(prefers-color-scheme: dark)');
    const onOsThemeChange = (): void => this.isOsDark.set(mediaQuery.matches);
    onOsThemeChange();
    mediaQuery.addEventListener('change', onOsThemeChange);
    this.destroyRef.onDestroy(() => mediaQuery.removeEventListener('change', onOsThemeChange));
  }
}
