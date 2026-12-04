import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { validateSudoCommands } from 'app/pages/credentials/users/user-form/validators/validate-sudo-commands';

describe('validateSudoCommands', () => {
  function createForm(commands: string[]): FieldTree<{ commands: string[] }> {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    return runInInjectionContext(TestBed.inject(Injector), () => {
      return form(signal({ commands }), (path) => validateSudoCommands(path.commands));
    });
  }

  it('returns an error when any command does not start with "/"', () => {
    const tree = createForm(['bin/ls', '/usr/bin/id']);

    expect(tree.commands().errors()).toEqual([
      expect.objectContaining({ kind: 'sudoCommands', message: 'Each command must start with \'/\'' }),
    ]);
  });

  it('passes when every command starts with "/"', () => {
    expect(createForm(['/bin/ls', '/usr/bin/id']).commands().errors()).toEqual([]);
  });

  it('passes an empty list', () => {
    expect(createForm([]).commands().errors()).toEqual([]);
  });
});
