import * as templateParser from '@angular-eslint/template-parser';
import { Rule, RuleTester } from 'eslint';
import untypedRule from './tn-table-column-label.mjs';

// The rule is plain JavaScript, so it comes in untyped.
const rule = untypedRule as Rule.RuleModule;

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: { parser: templateParser },
});

ruleTester.run('tn-table-column-label', rule, {
  valid: [
    '<tn-table><ng-container tnColumnDef="name" label="Name"></ng-container></tn-table>',
    '<tn-table><ng-container tnColumnDef="name" [label]="\'Name\' | translate"></ng-container></tn-table>',
    '<tn-table><ng-container [tnColumnDef]="column" label="Name"></ng-container></tn-table>',
    '<tn-table><ng-container [tnColumnDef]="column" [label]="titles().name"></ng-container></tn-table>',
    '<tn-table><ng-container tnColumnDef="state" [label]="\'State\' | translate" [hideLabel]="true"></ng-container></tn-table>',
    `<tn-table>
      <ng-template tnRowActionsDef let-row><button>Edit</button></ng-template>
      <ng-template tnDetailRowDef let-row>{{ row.name }}</ng-template>
    </tn-table>`,
    '<ng-container tnColumnDef="name"></ng-container>',
  ],
  invalid: [
    {
      code: '<tn-table><ng-container tnColumnDef="name"></ng-container></tn-table>',
      errors: [{ messageId: 'missingLabel', line: 1, column: 11 }],
    },
    {
      code: '<tn-table><ng-container [tnColumnDef]="column"></ng-container></tn-table>',
      errors: [{ messageId: 'missingLabel' }],
    },
    {
      code: '<tn-table><ng-container tnColumnDef="state" [hideLabel]="true"></ng-container></tn-table>',
      errors: [{ messageId: 'missingLabel' }],
    },
    {
      code: `<tn-table>
        <ng-container tnColumnDef="name">
          <ng-template tnHeaderCellDef>{{ 'Name' | translate }}</ng-template>
        </ng-container>
        @if (showSize) {
          <ng-container tnColumnDef="size" [label]="'Size' | translate"></ng-container>
          <ng-container tnColumnDef="used"></ng-container>
        }
      </tn-table>`,
      errors: [
        { messageId: 'missingLabel', line: 2 },
        { messageId: 'missingLabel', line: 7 },
      ],
    },
  ],
});
