import { NgStyle, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener,
  inject, input, OnDestroy, OnInit, Signal, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Store } from '@ngrx/store';
import { TranslateModule } from '@ngx-translate/core';
import { TnIconComponent } from '@truenas/ui-components';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import FontFaceObserver from 'fontfaceobserver';
import { filter, take, tap } from 'rxjs/operators';
import { ShellErrorCode } from 'app/enums/api.enum';
import { helptextGlobal } from 'app/helptext/global-helptext';
import { ShellConnectedEvent } from 'app/interfaces/shell.interface';
import { TerminalConfiguration } from 'app/interfaces/terminal.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { TerminalFontSizeComponent } from 'app/modules/terminal/components/font-size/terminal-font-size.component';
import { XtermAttachAddon } from 'app/modules/terminal/xterm-attach-addon';
import { ApiService } from 'app/modules/websocket/api.service';
import { ShellService } from 'app/services/shell.service';
import { AppState } from 'app/store';
import { waitForPreferences } from 'app/store/preferences/preferences.selectors';

@Component({
  selector: 'ix-terminal',
  templateUrl: './terminal.component.html',
  styleUrls: ['./terminal.component.scss'],
  providers: [ShellService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatProgressSpinner,
    NgStyle,
    TranslateModule,
    NgTemplateOutlet,
    PageHeaderComponent,
    TerminalFontSizeComponent,
    TnIconComponent,
  ],
})
export class TerminalComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private shellService = inject(ShellService);
  private store$ = inject<Store<AppState>>(Store);
  private authService = inject(AuthService);
  private destroyRef = inject(DestroyRef);

  readonly conf = input.required<TerminalConfiguration>();

  private readonly container: Signal<ElementRef<HTMLElement>> = viewChild.required('terminal', { read: ElementRef });

  waitParentChanges = 300;
  fontSize = 14;
  fontName = 'Inconsolata';
  defaultFontName = 'monospace';
  xterm: Terminal;
  protected readonly shellConnected = signal(false);
  protected readonly connectionId = signal<string>(undefined);
  protected readonly isReconnecting = signal(false);
  /** Why the user may not open this shell, or null while nothing has denied it. */
  protected readonly accessDeniedMessage = signal<string | null>(null);
  private autoReconnectEnabled = true;
  protected hasAttemptedAutoReconnect = false;
  terminalSettings = {
    cursorBlink: false,
    tabStopWidth: 8,
    cols: 80,
    rows: 20,
    focus: true,
    fontSize: this.fontSize,
    fontFamily: this.defaultFontName,
    allowTransparency: true,
  };

  private fitAddon: FitAddon;
  private attachAddon: XtermAttachAddon;
  private token: string;
  private resizeTimeout: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    // Gate shell connection on the `web_shell` privilege. Without this check a user
    // lacking that privilege is left staring at an indefinite "Connecting..." spinner.
    this.authService.hasWebShellAccess$.pipe(
      take(1),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((hasAccess) => {
      if (!hasAccess) {
        this.accessDeniedMessage.set(helptextGlobal.webShellAccessDenied);
        return;
      }
      this.startShell();
    });
  }

  private startShell(): void {
    if (this.conf().preInit) {
      this.conf().preInit?.().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.initShell();
      });
    } else {
      this.initShell();
    }

    const reconnectShell$ = this.conf().reconnectShell$;
    if (reconnectShell$) {
      reconnectShell$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.reconnect();
      });
    }

    this.store$.pipe(
      waitForPreferences,
      filter((preferences) => Boolean(preferences.sidenavStatus)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      if (this.shellConnected()) {
        this.scheduleResize();
      }
    });
  }

  @HostListener('window:resize')
  onWindowResized(): void {
    if (this.shellConnected()) {
      this.scheduleResize();
    }
  }

  private initShell(): void {
    this.authService.getOneTimeToken().pipe(
      take(1),
      tap((token) => {
        this.token = token;
        this.initializeWebShell();
        this.initializeTerminal();
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();
  }

  private initializeTerminal(): void {
    this.xterm = new Terminal(this.terminalSettings);

    this.fitAddon = new FitAddon();
    this.xterm.loadAddon(this.fitAddon);

    const font = new FontFaceObserver(this.fontName);

    font.load().then(() => {
      this.xterm.options.fontFamily = this.fontName;
      this.drawTerminal();
    }, (error: unknown) => {
      this.drawTerminal();
      console.error('Font is not available', error);
    });
  }

  private drawTerminal(): void {
    // The font can finish loading after the user has left the page or been refused the shell,
    // and there is no container to draw in either way.
    if (this.destroyRef.destroyed || this.accessDeniedMessage()) {
      return;
    }

    this.xterm.open(this.container().nativeElement);
    this.fitAddon.fit();
  }

  private updateTerminal(): void {
    if (this.shellConnected()) {
      this.xterm.clear();
    }

    if (this.attachAddon) {
      this.attachAddon.dispose();
    }

    this.attachAddon = new XtermAttachAddon(this.shellService);
    this.xterm.loadAddon(this.attachAddon);
  }

  private resizeTerm(): void {
    this.xterm.options.fontSize = this.fontSize;
    this.fitAddon.fit();
    const size = this.fitAddon.proposeDimensions();
    if (size && this.connectionId()) {
      this.api.call('core.resize_shell', [this.connectionId(), size.cols, size.rows]).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.xterm.focus();
      });
    }
  }

  protected onFontSizeChanged(newSize: number): void {
    this.fontSize = newSize;
    this.terminalSettings.fontSize = newSize;
    this.scheduleResize();
  }

  private scheduleResize(): void {
    clearTimeout(this.resizeTimeout);
    this.resizeTimeout = setTimeout(() => {
      this.resizeTerm();
    }, this.waitParentChanges);
  }

  private initializeWebShell(): void {
    this.shellService.connect(this.token, this.conf().connectionData);

    // VM, container and app shells each need a write role on top of `web_shell`, and middleware
    // only reports a missing one here. Any other failure falls through to the reconnect flow.
    this.shellService.shellFailed$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ error }) => {
        if (error === ShellErrorCode.NoAccess) {
          this.accessDeniedMessage.set(helptextGlobal.shellAccessDenied);
        }
      });

    this.shellService.shellConnected$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event: ShellConnectedEvent) => {
        this.shellConnected.set(event.connected);
        this.connectionId.set(event.id);

        if (event.connected) {
          this.isReconnecting.set(false);
          this.hasAttemptedAutoReconnect = false;
          this.updateTerminal();
          // Note: resizeTerm() is not called here because ix-terminal-font-size
          // component handles the initial resize when it emits fontSizeChanged on init.
        } else {
          // Connection lost or failed
          this.isReconnecting.set(false);

          // Start immediate automatic reconnection (only once) unless the shell was refused
          const canAutoReconnect = this.autoReconnectEnabled && !this.hasAttemptedAutoReconnect;
          if (canAutoReconnect && !this.accessDeniedMessage()) {
            this.hasAttemptedAutoReconnect = true;
            this.performAutoReconnect();
          }
        }
      });
  }

  reconnect(): void {
    this.isReconnecting.set(true);

    this.authService.getOneTimeToken().pipe(
      take(1),
      tap((token) => {
        this.token = token;
        this.shellService.connect(this.token, this.conf().connectionData);
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      error: () => {
        this.isReconnecting.set(false);
        // Manual reconnection failed - busy state will show reconnect button automatically
      },
    });
  }


  private performAutoReconnect(): void {
    if (!this.autoReconnectEnabled || this.shellConnected() || this.isReconnecting()) {
      return;
    }

    this.isReconnecting.set(true);

    this.authService.getOneTimeToken().pipe(
      take(1),
      tap((token) => {
        this.token = token;
        this.shellService.connect(this.token, this.conf().connectionData);
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      error: () => {
        this.isReconnecting.set(false);
        // Auto-reconnection failed, keep busy state to show manual reconnect option
      },
    });
  }

  isInstanceShell(): boolean {
    const data = this.conf().connectionData;
    return 'container_id' in data && 'use_console' in data;
  }

  ngOnDestroy(): void {
    this.shellService.disconnectIfSessionActive();
  }
}
