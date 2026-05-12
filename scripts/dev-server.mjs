import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { createServer } from 'node:http';

const root = resolve('.');
const portArg = process.argv.find((arg) => arg.startsWith('--port='));
const port = Number(portArg?.replace('--port=', '') ?? process.env.PORT ?? 5173);
const baseArg = process.argv.find((arg) => arg.startsWith('--base='));
const basePath = normalizeBasePath(baseArg?.replace('--base=', '') ?? '/');

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml; charset=utf-8'
};

createServer(async (request, response) => {
  try {
    const requestedPath = new URL(request.url ?? '/', `http://127.0.0.1:${port}`).pathname;
    const pathWithinBase = getPathWithinBase(requestedPath);

    if (pathWithinBase === null) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }

    if (pathWithinBase.redirectTo) {
      response.writeHead(308, { location: pathWithinBase.redirectTo });
      response.end();
      return;
    }

    const safePath = normalize(decodeURIComponent(pathWithinBase.pathname)).replace(/^(\.\.[/\\])+/, '');
    let filePath = join(root, safePath === '/' ? 'index.html' : safePath);

    if (!filePath.startsWith(root)) {
      response.writeHead(403);
      response.end('Forbidden');
      return;
    }

    const fileStat = await stat(filePath).catch(() => null);
    if ((!fileStat || fileStat.isDirectory()) && extname(filePath)) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }

    if (!fileStat || fileStat.isDirectory()) {
      filePath = join(root, 'index.html');
    }

    response.writeHead(200, {
      'content-type': mimeTypes[extname(filePath)] ?? 'application/octet-stream',
      'cache-control': 'no-store'
    });
    createReadStream(filePath).pipe(response);
  } catch (error) {
    response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    response.end(String(error));
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`3D Pokedex running at http://127.0.0.1:${port}${basePath === '/' ? '/' : basePath}`);
});

function normalizeBasePath(value) {
  const rawValue = value?.trim() || '/';
  const withLeadingSlash = rawValue.startsWith('/') ? rawValue : `/${rawValue}`;
  return withLeadingSlash.endsWith('/') ? withLeadingSlash : `${withLeadingSlash}/`;
}

function getPathWithinBase(requestedPath) {
  if (basePath === '/') {
    return { pathname: requestedPath };
  }

  const basePrefix = basePath.slice(0, -1);
  if (requestedPath === basePrefix) {
    return { redirectTo: basePath };
  }

  if (!requestedPath.startsWith(basePath)) {
    return null;
  }

  return { pathname: requestedPath.slice(basePrefix.length) || '/' };
}
