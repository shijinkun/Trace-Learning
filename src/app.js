import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { AssistantService } from './assistant.js';
import { loadConfig } from './config.js';
import { TraceDatabase } from './database.js';
import { assertAllowedKeys, HttpError } from './errors.js';
import { GroupService } from './group.js';
import { LearningService } from './learning.js';
import { createSocial } from './social.js';
import { reviewSocial } from './social-review.js';
import { enforceSameOrigin, identifyGuest, readJson, sendJson, setSecurityHeaders } from './security.js';

const COLLECTION_ROUTE = /^\/api\/v1\/(tasks|schedule|materials|outfits|progress|conversations)$/;
const ITEM_ROUTE = /^\/api\/v1\/(tasks|schedule|materials|outfits|progress|conversations)\/([A-Za-z0-9][A-Za-z0-9_-]{0,79})$/;
const CONTENT_TYPES = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
}));

function inside(parent, candidate) {
  const path = relative(parent, candidate);
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path));
}

function requireMethod(request, allowed) {
  if (!allowed.includes(request.method)) {
    throw new HttpError(405, 'METHOD_NOT_ALLOWED', '请求方法不支持', undefined, { Allow: allowed.join(', ') });
  }
}

async function serveStatic(request, response, pathname, publicDir) {
  requireMethod(request, ['GET', 'HEAD']);
  setSecurityHeaders(response, false);
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    throw new HttpError(400, 'INVALID_PATH', 'URL 路径编码无效');
  }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.split('/').some((part) => part.startsWith('.'))) {
    throw new HttpError(404, 'STATIC_NOT_FOUND', '静态文件不存在');
  }

  let filePath = resolve(publicDir, `.${decoded}`);
  if (!inside(publicDir, filePath)) throw new HttpError(403, 'PATH_REJECTED', '静态文件路径越界');
  let root;
  try {
    root = await realpath(publicDir);
  } catch {
    throw new HttpError(404, 'STATIC_NOT_FOUND', '静态文件不存在');
  }

  let information;
  try {
    information = await stat(filePath);
    if (information.isDirectory()) {
      filePath = resolve(filePath, 'index.html');
      information = await stat(filePath);
    }
  } catch {
    throw new HttpError(404, 'STATIC_NOT_FOUND', '静态文件不存在');
  }
  let realFile;
  try {
    realFile = await realpath(filePath);
  } catch {
    throw new HttpError(404, 'STATIC_NOT_FOUND', '静态文件不存在');
  }
  if (!information.isFile() || !inside(root, realFile)) {
    throw new HttpError(404, 'STATIC_NOT_FOUND', '静态文件不存在');
  }
  const extension = extname(filePath).toLowerCase();
  const contentType = CONTENT_TYPES.get(extension);
  if (!contentType) throw new HttpError(404, 'STATIC_NOT_FOUND', '静态文件类型不支持');

  const noCache = extension === '.html'
    || (['.js', '.css'].includes(extension) && !/[.-][a-f0-9]{8,}(?=\.)/i.test(filePath));
  response.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': information.size,
    'Cache-Control': noCache ? 'no-cache' : 'public, max-age=300',
  });
  if (request.method === 'HEAD') response.end();
  else await pipeline(createReadStream(filePath), response);
}

export function createApplication(config = loadConfig(), options = {}) {
  const database = new TraceDatabase(config.dataDir);
  const learning = new LearningService(database);
  const assistant = new AssistantService(database, learning, config.provider ?? config.deepseek, options.fetchImpl);
  const group = new GroupService(database, assistant);
  const social = createSocial();

  const server = createServer(async (request, response) => {
    try {
      if (typeof request.url !== 'string' || !request.url.startsWith('/') || request.url.startsWith('//')) {
        throw new HttpError(400, 'INVALID_URL', '请求 URL 无效');
      }
      const url = new URL(request.url, 'http://trace.local');
      const pathname = url.pathname;
      const isApi = pathname === '/api' || pathname.startsWith('/api/');
      setSecurityHeaders(response, isApi);

      if (pathname === '/api/v1/health') {
        requireMethod(request, ['GET']);
        sendJson(response, 200, {
          status: database.ping() ? 'ok' : 'unavailable',
          service: '芽迹 Trace',
          version: 1,
          ai: { mode: assistant.defaultMode, model: assistant.defaultModel },
        });
        return;
      }

      if (!isApi) {
        await serveStatic(request, response, pathname, config.publicDir);
        return;
      }

      enforceSameOrigin(request);
      // 真人讨论使用独立的短期会话，轮询不创建学习档案或访客 Cookie。
      if (pathname === '/api/v1/social') {
        requireMethod(request, ['POST']);
        const site = request.headers['sec-fetch-site'];
        if (!request.headers.origin || (site && site !== 'same-origin')) {
          throw new HttpError(403, 'ORIGIN_REJECTED', '请在当前站点操作。');
        }
        const body = await readJson(request, 16 * 1024);
        if (body.action === 'summaryContext') throw new HttpError(400, 'VALIDATION_ERROR', '请选择有效的讨论操作。');
        const address = request.socket.remoteAddress;
        sendJson(response, 200, body.action === 'review'
          ? await reviewSocial(social, body, address, assistant) : social(body, address));
        return;
      }
      const guest = identifyGuest(request);
      learning.ensureGuest(guest.userId);
      if (guest.setCookie) response.setHeader('Set-Cookie', guest.setCookie);

      if (pathname === '/api/v1/state') {
        requireMethod(request, ['GET', 'PUT']);
        if (request.method === 'GET') {
          sendJson(response, 200, learning.snapshot(guest.userId));
        } else {
          const body = await readJson(request, config.stateBodyLimitBytes ?? config.bodyLimitBytes);
          assertAllowedKeys(body, new Set(['state', 'expectedRevision']));
          if (body.expectedRevision !== undefined
            && (!Number.isInteger(body.expectedRevision) || body.expectedRevision < 0)) {
            throw new HttpError(400, 'VALIDATION_ERROR', 'expectedRevision 必须是非负整数');
          }
          sendJson(response, 200, learning.replace(guest.userId, body.state, body.expectedRevision));
        }
        return;
      }

      if (pathname === '/api/v1/assistant/ask') {
        requireMethod(request, ['POST']);
        const body = await readJson(request, config.bodyLimitBytes);
        sendJson(response, 200, await assistant.ask(guest.userId, body));
        return;
      }

      if (pathname === '/api/v1/review/quiz') {
        requireMethod(request, ['POST']);
        const body = await readJson(request, config.bodyLimitBytes);
        sendJson(response, 200, await assistant.createQuiz(guest.userId, body));
        return;
      }

      if (pathname === '/api/v1/review/feedback') {
        requireMethod(request, ['POST']);
        const body = await readJson(request, config.bodyLimitBytes);
        sendJson(response, 200, assistant.feedback(guest.userId, body));
        return;
      }

      if (pathname === '/api/v1/group') {
        requireMethod(request, ['GET', 'POST']);
        if (request.method === 'GET') {
          sendJson(response, 200, group.snapshot(guest.userId));
        } else {
          const body = await readJson(request, config.bodyLimitBytes);
          sendJson(response, 200, await group.handle(guest.userId, body));
        }
        return;
      }

      const collectionMatch = pathname.match(COLLECTION_ROUTE);
      if (collectionMatch) {
        requireMethod(request, ['GET', 'POST']);
        const collection = collectionMatch[1];
        if (request.method === 'GET') {
          const snapshot = learning.snapshot(guest.userId);
          sendJson(response, 200, { items: snapshot.state[collection], revision: snapshot.revision });
        } else {
          const body = await readJson(request, config.bodyLimitBytes);
          sendJson(response, 201, learning.create(guest.userId, collection, body));
        }
        return;
      }

      const itemMatch = pathname.match(ITEM_ROUTE);
      if (itemMatch) {
        requireMethod(request, ['GET', 'PATCH', 'DELETE']);
        const [, collection, id] = itemMatch;
        if (request.method === 'GET') {
          const snapshot = learning.snapshot(guest.userId);
          const item = snapshot.state[collection].find((candidate) => candidate.id === id);
          if (!item) throw new HttpError(404, 'ITEM_NOT_FOUND', '记录不存在');
          sendJson(response, 200, { item, revision: snapshot.revision });
        } else if (request.method === 'PATCH') {
          const body = await readJson(request, config.bodyLimitBytes);
          sendJson(response, 200, learning.update(guest.userId, collection, id, body));
        } else {
          sendJson(response, 200, learning.remove(guest.userId, collection, id));
        }
        return;
      }

      throw new HttpError(404, 'API_NOT_FOUND', 'API 接口不存在');
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      if (error instanceof HttpError) {
        sendJson(response, error.status, {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details === undefined ? {} : { details: error.details }),
          },
        }, error.headers);
      } else {
        sendJson(response, 500, { error: { code: 'INTERNAL_ERROR', message: '服务暂时不可用' } });
      }
    }
  });

  server.on('clientError', (_error, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
  });

  let closed = false;
  return {
    server,
    database,
    learning,
    assistant,
    async close() {
      if (closed) return;
      closed = true;
      if (server.listening) {
        await new Promise((resolveClose, rejectClose) => {
          server.close((error) => error ? rejectClose(error) : resolveClose());
        });
      }
      database.close();
    },
  };
}
