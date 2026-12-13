// Directory pages only. Keep slugs, filenames and query strings out of this API.
export function pagePath(path) {
  if (!/^\/(?!\/)/.test(path) || /\/\/|[?#\\\s]|(?:^|\/)\.{1,2}(?:\/|$)|\.[a-z0-9]+\/?$/i.test(path)) {
    throw new Error('Invalid directory page path: ' + path);
  }
  return path.endsWith('/') ? path : path + '/';
}
