import {
  ChangeDetectionStrategy, Component, ElementRef, OnInit, inject,
} from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Theme } from 'app/interfaces/theme.interface';
import { LanguageService } from 'app/modules/language/language.service';
import { ThemeService } from 'app/modules/theme/theme.service';

@Component({
  selector: 'ix-blank-layout',
  templateUrl: './blank-layout.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet],
})
export class BlankLayoutComponent implements OnInit {
  language = inject(LanguageService);
  private themeService = inject(ThemeService);
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    const language = this.language;

    // Translator init
    language.setLanguageFromBrowser();
  }

  ngOnInit(): void {
    const theme = this.themeService.getActiveTheme();
    this.setCssVars(theme);
    // Pages here (sign-in) render tn-* controls, which read the library's --tn-* tokens.
    // Without this they keep the library default until the admin layout loads a theme.
    this.themeService.syncComponentLibraryTheme(theme.name);
  }

  private setCssVars(theme: Theme): void {
    const palette = Object.keys(theme) as (keyof Theme)[];
    palette.splice(0, 6);

    const layoutElement = this.elementRef.nativeElement;

    palette.forEach((color) => {
      layoutElement.style.setProperty('--' + color, theme[color] as string);
      document.documentElement.style.setProperty('--' + color, theme[color] as string);
    });
    layoutElement.style.setProperty('--primary', theme.primary);
    layoutElement.style.setProperty('--accent', theme.accent);
    document.documentElement.style.setProperty('--primary', theme.primary);
    document.documentElement.style.setProperty('--accent', theme.accent);
    document.documentElement.style.setProperty('--lines', theme['alt-bg1']);
  }
}
