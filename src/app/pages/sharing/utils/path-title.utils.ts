export interface PathTitle {
  /** Everything up to and including the last `/`, or empty when there is nothing to split off. */
  parent: string;
  name: string;
}

/**
 * Splits a path for a card title that shows the parent folder small above the last segment. Rendered
 * as two adjacent spans, the parts still read as the whole path in a table cell.
 */
export function splitPath(path: string | null | undefined): PathTitle {
  const value = path ?? '';
  const cut = value.lastIndexOf('/');
  if (cut <= 0 || cut === value.length - 1) {
    return { parent: '', name: value };
  }
  return { parent: value.slice(0, cut + 1), name: value.slice(cut + 1) };
}
