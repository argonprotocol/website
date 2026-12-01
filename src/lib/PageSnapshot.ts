export interface PageSnapshot {
  path: string;
  renderedAt: string;
  notFound?: boolean;
}

let snapshot: PageSnapshot | undefined;

export function setPageSnapshot(value: PageSnapshot | undefined) {
  snapshot = value;
}

export function getPageSnapshot() {
  return snapshot;
}
