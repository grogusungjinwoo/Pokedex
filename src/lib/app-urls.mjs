const absoluteUrlPattern = /^[a-z][a-z\d+.-]*:/i;

export function createAppUrlResolver(appRootOrModuleUrl = import.meta.url) {
  const appRoot = getAppRootUrl(appRootOrModuleUrl);

  return (path) => {
    if (absoluteUrlPattern.test(path)) {
      return path;
    }

    return new URL(String(path).replace(/^\/+/, ''), appRoot).href;
  };
}

export function getAppRootUrl(appRootOrModuleUrl = import.meta.url) {
  const url = new URL(appRootOrModuleUrl);
  url.hash = '';
  url.search = '';

  const srcIndex = url.pathname.lastIndexOf('/src/');
  if (srcIndex >= 0) {
    url.pathname = url.pathname.slice(0, srcIndex + 1);
    return url.href;
  }

  if (!url.pathname.endsWith('/')) {
    url.pathname = `${url.pathname.replace(/\/[^/]*$/, '')}/`;
  }

  return url.href;
}
