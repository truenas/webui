import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { Theme } from 'app/interfaces/theme.interface';
import { LanguageService } from 'app/modules/language/language.service';
import { BlankLayoutComponent } from 'app/modules/layout/blank-layout/blank-layout.component';
import { defaultTheme } from 'app/modules/theme/theme.constants';
import { ThemeService } from 'app/modules/theme/theme.service';

describe('BlankLayoutComponent', () => {
  let spectator: Spectator<BlankLayoutComponent>;
  const createComponent = createComponentFactory({
    component: BlankLayoutComponent,
    providers: [
      mockProvider(LanguageService),
      mockProvider(ThemeService, {
        getActiveTheme: jest.fn(() => ({ ...defaultTheme, name: 'nord' }) as Theme),
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
  });

  it('syncs the stored theme to the component library so tn-* controls match the page', () => {
    expect(spectator.inject(ThemeService).syncComponentLibraryTheme).toHaveBeenCalledWith('nord');
  });

  it('applies the stored theme palette to the page', () => {
    expect(document.documentElement.style.getPropertyValue('--bg1')).toBe(defaultTheme.bg1);
  });
});
