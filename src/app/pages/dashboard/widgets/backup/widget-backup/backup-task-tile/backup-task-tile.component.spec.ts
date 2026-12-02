import { Spectator, createComponentFactory } from '@ngneat/spectator/jest';
import { MockComponent } from 'ng-mocks';
import { BackupTile } from 'app/interfaces/cloud-backup.interface';
import { IxDateComponent } from 'app/modules/dates/pipes/ix-date/ix-date.component';
import { BackupTaskTileComponent } from './backup-task-tile.component';

describe('BackupTaskTileComponent', () => {
  let spectator: Spectator<BackupTaskTileComponent>;
  const createComponent = createComponentFactory({
    component: BackupTaskTileComponent,
    imports: [MockComponent(IxDateComponent)],
  });

  beforeEach(() => {
    spectator = createComponent();
  });

  describe('Conditional rendering based on tile input', () => {
    it('should display tile content if tile is provided', () => {
      const mockTile = {
        type: 'Cloud Sync',
        title: 'Backup Summary',
        totalSend: 5,
        failedSend: 1,
        totalReceive: 3,
        failedReceive: 0,
        lastWeekSend: 2,
        lastWeekReceive: 1,
      };
      spectator.setInput('tile', mockTile);
      spectator.detectChanges();

      expect(spectator.query('.title')).toHaveText('Backup Summary');
      // Keyed by the untranslated type, so the id survives a change of UI language.
      expect(spectator.query('.title')).toHaveAttribute('data-test', 'text-backup-tasks-cloud-sync-title');
      expect(spectator.queryAll('.label')[1]).toHaveText('3 receive tasks');
      expect(spectator.queryAll('.label')[2]).toHaveText('Total failed: 1');
      expect(spectator.queryAll('.label')[3]).toHaveText('2 sent tasks this week');
      expect(spectator.queryAll('.label')[4]).toHaveText('1 received task this week');
      expect(spectator.queryAll('.label')[5].textContent!.replace(/\s+/g, ' ').trim()).toBe('Last successful: Never');
    });

    it('shows the last successful task date through ix-date', () => {
      spectator.setInput('tile', {
        title: 'Backup Summary',
        lastSuccessfulTask: { $date: 1710491651000 },
      } as BackupTile);
      spectator.detectChanges();

      expect(spectator.queryAll('.label')[5]).toHaveText('Last successful:');
      expect(spectator.query(IxDateComponent)!.date).toBe(1710491651000);
    });

    it('should not display tile content if tile is not provided', () => {
      spectator.setInput('tile', null);
      spectator.detectChanges();

      expect(spectator.query('.tile')).not.toExist();
    });
  });

  describe('Conditional rendering within tile based on hasSendTasks', () => {
    it('should show backup actions if hasSendTasks is true and totalSend is 0', () => {
      const mockTile = {
        title: 'No Send Tasks',
        totalSend: 0,
        failedSend: 0,
        totalReceive: 2,
        failedReceive: 1,
      };
      spectator.setInput('tile', mockTile);
      spectator.setInput('hasSendTasks', true);
      spectator.detectChanges();

      expect(spectator.query('.backup-actions')).toExist();
      // The narrow, stacked layout trades title size for the room the actions need.
      expect(spectator.query('.tile-content')).toHaveClass('with-actions');
    });

    it('should not show backup actions if the tile has send tasks of its own', () => {
      const mockTile = {
        title: 'Has Send Tasks',
        totalSend: 1,
        failedSend: 0,
        totalReceive: 0,
        failedReceive: 0,
      };
      spectator.setInput('tile', mockTile);
      spectator.setInput('hasSendTasks', true);
      spectator.detectChanges();

      expect(spectator.query('.backup-actions')).not.toExist();
      expect(spectator.query('.tile-content')).not.toHaveClass('with-actions');
    });
  });

  describe('Dynamic content based on tile properties', () => {
    it('should display correct classes and icons based on task failure', () => {
      const mockTile = {
        failedSend: 1,
        failedReceive: 0,
      };
      spectator.setInput('tile', mockTile);
      spectator.detectChanges();

      expect(spectator.query('.icon.warn')).toExist();
      expect(spectator.query('.icon.safe')).toExist();
    });
  });
});
