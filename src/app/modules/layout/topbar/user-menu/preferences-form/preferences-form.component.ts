import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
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
import {
  Subscription, defer, merge, of, startWith,
} from 'rxjs';
import { secondsToDuration } from 'app/helpers/time.helpers';
import { WINDOW } from 'app/helpers/window.helper';
import { Option } from 'app/interfaces/option.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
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

@Component({
  selector: 'ix-preferences-form',
  templateUrl: './preferences-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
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
export class PreferencesFormComponent extends IxFormHostForm implements OnInit {
  private fb = inject(FormBuilder);
  private store$ = inject<Store<AppState>>(Store);
  private translate = inject(TranslateService);
  private themeService = inject(ThemeService);
  private localeService = inject(LocaleService);
  private langService = inject(LanguageService);
  private sysGeneralService = inject(SystemGeneralService);
  private window = inject<Window>(WINDOW);
  private destroyRef = inject(DestroyRef);

  private previewSubscription: Subscription;

  // The stored lifetime in seconds. Values saved before the field moved to minutes may not be
  // whole minutes (e.g. 30 or 305); they are kept as-is unless the user edits the field.
  private storedLifetime = signal(defaultPreferences.lifetime);

  protected readonly form = this.fb.nonNullable.group({
    theme: ['', [Validators.required]],
    syncThemeWithOS: [false],
    lightTheme: [''],
    darkTheme: [''],
    language: ['', [Validators.required]],
    date_format: [''],
    time_format: [''],
    // Edited in minutes; the stored preference (and AuthService) stays in seconds.
    token_lifetime: [secondsToMinutes(defaultPreferences.lifetime), [
      Validators.required,
      Validators.min(Math.ceil(minSessionLifetime / 60)),
      Validators.max(Math.floor(maxSessionLifetime / 60)),
    ]],
  });

  protected isSyncWithOs = toSignal(
    this.form.controls.syncThemeWithOS.valueChanges.pipe(startWith(false)),
    { initialValue: false },
  );

  private tokenLifetime = toSignal(
    this.form.controls.token_lifetime.valueChanges,
    { initialValue: this.form.controls.token_lifetime.value },
  );

  protected sessionTimeoutHint = computed(() => {
    const minutes = Number(this.tokenLifetime());
    // `tokenLifetime` emits after the control is marked dirty, so `pristine` is current here.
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
    this.setupThemePreview();
  }

  ngOnInit(): void {
    this.store$.pipe(waitForGeneralConfig, takeUntilDestroyed(this.destroyRef)).subscribe((config) => {
      this.setTimeOptions(config.timezone);
    });

    this.store$.pipe(waitForPreferences, takeUntilDestroyed(this.destroyRef)).subscribe((preferences) => {
      this.storedLifetime.set(preferences.lifetime || defaultPreferences.lifetime);
      // Preferences reload while the form is open (Advanced Settings refreshes them as it opens), and
      // a reload must not undo what the user has already typed: only untouched fields follow it.
      this.form.patchValue(pickBy({
        theme: preferences.userTheme,
        syncThemeWithOS: preferences.syncThemeWithOS ?? false,
        lightTheme: preferences.lightTheme ?? defaultPreferences.lightTheme,
        darkTheme: preferences.darkTheme ?? defaultPreferences.darkTheme,
        language: preferences.language || defaultPreferences.language,
        date_format: preferences.dateFormat || defaultPreferences.dateFormat,
        time_format: preferences.timeFormat || defaultPreferences.timeFormat,
        token_lifetime: secondsToMinutes(this.storedLifetime()),
      }, (_, name) => this.form.controls[name as keyof typeof this.form.controls].pristine));
    });

    this.form.controls.syncThemeWithOS.valueChanges.pipe(
      startWith(this.form.controls.syncThemeWithOS.value),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((sync) => {
      const { theme, lightTheme, darkTheme } = this.form.controls;
      if (sync) {
        theme.clearValidators();
        lightTheme.setValidators([Validators.required]);
        darkTheme.setValidators([Validators.required]);
      } else {
        theme.setValidators([Validators.required]);
        lightTheme.clearValidators();
        darkTheme.clearValidators();
      }
      theme.updateValueAndValidity();
      lightTheme.updateValueAndValidity();
      darkTheme.updateValueAndValidity();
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
    const values = this.form.getRawValue();

    this.previewSubscription.unsubscribe();
    this.store$.dispatch(lifetimeTokenUpdated({
      lifetime: this.keepsStoredLifetime() ? this.storedLifetime() : values.token_lifetime * 60,
    }));
    this.store$.dispatch(guiFormSubmitted({
      theme: values.theme,
      syncThemeWithOS: values.syncThemeWithOS,
      lightTheme: values.lightTheme,
      darkTheme: values.darkTheme,
    }));
    const effectiveTheme = values.syncThemeWithOS
      ? this.getOsTheme(values.lightTheme, values.darkTheme)
      : values.theme;
    this.themeService.updateThemeInLocalStorage(this.themeService.findTheme(effectiveTheme));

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
    return this.storedLifetime() % 60 !== 0 && this.form.controls.token_lifetime.pristine;
  }

  private setTimeOptions(tz: string): void {
    this.dateFormatOptions.set(this.localeService.getDateFormatOptions(tz));
    this.timeFormatOptions.set(this.localeService.getTimeFormatOptions(tz));
  }

  private getOsTheme(light: string, dark: string): string {
    return this.window.matchMedia('(prefers-color-scheme: dark)').matches ? dark : light;
  }

  private setupThemePreview(): void {
    const {
      theme,
      // eslint-disable-next-line @typescript-eslint/naming-convention -- "OS" acronym violates strictCamelCase
      syncThemeWithOS,
      lightTheme,
      darkTheme,
    } = this.form.controls;

    this.previewSubscription = merge(
      theme.valueChanges,
      syncThemeWithOS.valueChanges,
      lightTheme.valueChanges,
      darkTheme.valueChanges,
    ).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      const effectiveTheme = syncThemeWithOS.value
        ? this.getOsTheme(lightTheme.value, darkTheme.value)
        : theme.value;
      this.store$.dispatch(themeChangedInGuiForm({ theme: effectiveTheme }));
    });

    const mediaQuery = this.window.matchMedia('(prefers-color-scheme: dark)');
    const onOsThemeChange = (): void => {
      if (!syncThemeWithOS.value) {
        return;
      }
      const effectiveTheme = this.getOsTheme(lightTheme.value, darkTheme.value);
      this.store$.dispatch(themeChangedInGuiForm({ theme: effectiveTheme }));
    };
    mediaQuery.addEventListener('change', onOsThemeChange);
    this.destroyRef.onDestroy(() => mediaQuery.removeEventListener('change', onOsThemeChange));
  }
}
