import { signal } from '@angular/core';
import { Spectator, createComponentFactory } from '@ngneat/spectator/jest';
import { TnTableComponent } from '@truenas/ui-components';
import {
  TableDetailsRowComponent,
} from 'app/modules/tn-table/components/table-details-row/table-details-row.component';
import { TableColumn } from 'app/modules/tn-table/interfaces/table-column.interface';

interface TestRow {
  name: string;
  size: number;
  enabled: boolean;
  lastRun: number;
  comment?: string;
}

const testRow: TestRow = {
  name: 'first', size: 0, enabled: false, lastRun: 1653730000000,
};

describe('TableDetailsRowComponent', () => {
  let spectator: Spectator<TableDetailsRowComponent<TestRow>>;

  const createComponent = createComponentFactory({
    component: TableDetailsRowComponent<TestRow>,
  });

  function setColumns(hiddenColumns: TableColumn<TestRow>[], isCardMode = false): void {
    spectator = createComponent({
      props: { hiddenColumns, row: testRow, uniqueRowTag: 'row-first' },
      providers: [
        { provide: TnTableComponent, useValue: { isCardMode: signal(isCardMode) } },
      ],
    });
  }

  it('prints a hidden column from its propertyName', () => {
    setColumns([{ title: 'Name', propertyName: 'name' }]);

    expect(spectator.query('.table-hidden-columns')).toHaveText('Name:');
    expect(spectator.query('.table-hidden-columns')).toHaveText('first');
  });

  it('prefers getValue over the raw property', () => {
    setColumns([{ title: 'Size', propertyName: 'size', getValue: (row) => `${row.size} B` }]);

    expect(spectator.query('.table-hidden-columns')).toHaveText('0 B');
  });

  it('prefers formatValue over getValue, for a value the table formats in its own cell', () => {
    setColumns([{
      title: 'Enabled',
      propertyName: 'enabled',
      getValue: (row) => row.enabled,
      formatValue: (row) => (row.enabled ? 'Yes' : 'No'),
    }]);

    expect(spectator.query('.table-hidden-columns')).toHaveText('No');
  });

  it('keeps a falsy value rather than blanking it', () => {
    setColumns([{ title: 'Size', propertyName: 'size' }]);

    expect(spectator.query('.table-hidden-columns')).toHaveText('0');
  });

  it('carries the row tag in the printed value test id, matching the table cells', () => {
    setColumns([{ title: 'Name', propertyName: 'name' }]);

    expect(spectator.query('.table-hidden-columns dd')).toHaveAttribute('data-test', 'text-name-row-first-row-text');
  });

  // The ix cell components tagged a value by cell kind, so a hidden Yes/No or relative-date
  // column resolved its own suffix rather than `row-text` — selectors aimed at those values keep
  // matching in the details row.
  it('tags the printed value with the suffix the column\'s own cell resolves', () => {
    setColumns([{
      title: 'Recursive',
      propertyName: 'enabled',
      formatValue: (row) => (row.enabled ? 'Yes' : 'No'),
      testIdSuffix: 'row-yesno',
    }]);

    expect(spectator.query('.table-hidden-columns dd'))
      .toHaveAttribute('data-test', 'text-recursive-row-first-row-yesno');
  });

  it('leaves an empty value blank in a table', () => {
    setColumns([{ title: 'Comment', propertyName: 'comment' }]);

    expect(spectator.query('.table-hidden-columns dt')).toHaveExactText('Comment:');
    expect(spectator.query('.table-hidden-columns dd')).toHaveExactText('');
  });

  it('labels a value without a colon on a card, and shows a dash for an empty one but not for 0', () => {
    setColumns([
      { title: 'Comment', propertyName: 'comment' },
      { title: 'Size', propertyName: 'size' },
    ], true);

    expect(spectator.queryAll('.table-hidden-columns dt').map((label) => label.textContent)).toEqual(['Comment', 'Size']);
    expect(spectator.queryAll('.table-hidden-columns dd').map((value) => value.textContent)).toEqual(['—', '0']);
  });

  it('renders nothing when every column is visible', () => {
    setColumns([]);

    expect(spectator.query('.table-hidden-columns')).not.toExist();
  });
});
