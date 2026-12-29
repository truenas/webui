/**
 * The shared shell terminal, `ix-terminal` (`terminal.component.html`), as an app container's Shell
 * and System > Shell open it. The container and VM consoles render the same component.
 *
 * xterm draws with its DOM renderer, so what the shell prints is real text inside the tagged div.
 * That div also holds xterm's measuring spans (runs of `W`), so read it with `toContainText`, never
 * `toHaveText`.
 */
export const terminalLocators = {
  /** `<div #terminal tnTestId="terminal">`, xterm's host. Clicking it focuses xterm's input. */
  terminal: '[data-test="terminal"]',
  /**
   * xterm's hidden input, which takes the keystrokes. The terminal focuses it once middleware has
   * answered the first `core.resize_shell`, so focus here means the shell has been fitted.
   */
  input: '[data-test="terminal"] .xterm-helper-textarea',
  /** The rows and columns xterm has drawn, a whole number of characters wide. No id: xterm renders it. */
  screen: '[data-test="terminal"] .xterm-screen',
  /**
   * `ix-terminal-font-size`, which the page header renders only once the shell has connected. The
   * readiness signal: the "Connecting..." overlay before it has no id.
   */
  increaseFontSize: '[data-test="button-increase-font-size"]',
} as const;
