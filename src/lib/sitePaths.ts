import toc from '../screens/docs/toc.json';

export function docEntries() {
  return toc.flatMap(group => group.items.filter(item => item.isActive).map(item => {
    const suffix = `${group.base}/${item.link}`.replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
    return { path: suffix ? `/docs/${suffix}` : '/docs', title: item.title };
  }));
}

export function canonicalPath(path: string) {
  return path.replace(/\/+$/, '') || '/';
}

export function articlePath(id: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._~-]*$/.test(id) || id === '.' || id === '..') {
    throw new Error(`Unsafe article ID: ${id}`);
  }
  return `/updates/${id}`;
}
