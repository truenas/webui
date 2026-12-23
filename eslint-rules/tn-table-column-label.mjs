/**
 * tn-table's card layout labels each field from the column's `label` (or `cardLabel`), never from
 * its `tnHeaderCellDef` template, so a column without one shows its raw id on the card. This flags
 * an element inside `<tn-table>` that carries `tnColumnDef` (plain or bound) but neither `label`
 * nor `[label]`. `hideLabel` does not exempt a column: the label is still what screen readers and
 * cards read. See docs/devs/tn-table-cards.md.
 *
 * `tnRowActionsDef` and `tnDetailRowDef` are not columns and are not checked.
 */

function hasName(nodes, name) {
  return nodes.some((node) => node.name === name);
}

function hasDirective(element, name) {
  return hasName(element.attributes, name) || hasName(element.inputs, name);
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require a `label` on every tn-table column',
    },
    schema: [],
    messages: {
      missingLabel: 'A tn-table column needs `label` or `[label]`: the card layout labels its field from it, '
        + 'never from `tnHeaderCellDef`. See docs/devs/tn-table-cards.md.',
    },
  },
  create(context) {
    let tableDepth = 0;

    return {
      'Element[name="tn-table"]'() {
        tableDepth += 1;
      },
      'Element[name="tn-table"]:exit'() {
        tableDepth -= 1;
      },
      Element(node) {
        if (tableDepth === 0 || !hasDirective(node, 'tnColumnDef') || hasDirective(node, 'label')) {
          return;
        }
        const { start, end } = node.startSourceSpan;
        context.report({
          loc: {
            start: { line: start.line + 1, column: start.col },
            end: { line: end.line + 1, column: end.col },
          },
          messageId: 'missingLabel',
        });
      },
    };
  },
};
