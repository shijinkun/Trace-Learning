import { createHash, randomBytes } from 'node:crypto';
import { HttpError } from './errors.js';

const COOKIE_NAME = 'trace_guest';
const COOKIE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function parseCookies(header = '') {
  const cookies = new Map();
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const name = part.slice(0, separator).trim();
    try {
      cookies.set(name, decodeURIComponent(part.slice(separator + 1).trim()));
    } catch {
      // 无效 Cookie 按未登录访客处理。
    }
  }
  return cookies;
}

export function identifyGuest(request) {
  const supplied = parseCookies(request.headers.cookie).get(COOKIE_NAME);
  const valid = typeof supplied === 'string' && COOKIE_PATTERN.test(supplied);
  const token = valid ? supplied : randomBytes(32).toString('base64url');
  return {
    userId: createHash('sha256').update(token).digest('hex'),
    setCookie: valid ? null : `${COOKIE_NAME}=${token}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Strict`,
  };
}

export function enforceSameOrigin(request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
  if (request.headers['sec-fetch-site'] === 'cross-site') {
    throw new HttpError(403, 'CROSS_SITE_REJECTED', '拒绝跨站请求');
  }
  const origin = request.headers.origin;
  if (!origin) return;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    throw new HttpError(403, 'ORIGIN_REJECTED', '请求来源无效');
  }
  const host = request.headers.host;
  if (!host || !['http:', 'https:'].includes(parsed.protocol) || parsed.host.toLowerCase() !== host.toLowerCase()) {
    throw new HttpError(403, 'ORIGIN_REJECTED', '请求来源与当前服务不一致');
  }
}

export async function readJson(request, limit) {
  const contentType = request.headers['content-type'] ?? '';
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?\s*$/i.test(contentType)) {
    throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', '请求体必须使用 application/json; charset=utf-8');
  }
  const lengthHeader = request.headers['content-length'];
  if (lengthHeader !== undefined) {
    const length = Number(lengthHeader);
    if (!Number.isSafeInteger(length) || length < 0) {
      throw new HttpError(400, 'INVALID_CONTENT_LENGTH', 'Content-Length 无效');
    }
    if (length > limit) {
      // 提前关闭正在上传的连接会让部分客户端只收到 ECONNRESET。
      // 丢弃后续字节，不再缓存或解析，保留发送 413 的机会。
      request.resume();
      throw new HttpError(413, 'BODY_TOO_LARGE', `JSON 请求体不能超过 ${limit} 字节`);
    }
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      request.resume();
      throw new HttpError(413, 'BODY_TOO_LARGE', `JSON 请求体不能超过 ${limit} 字节`);
    }
    chunks.push(chunk);
  }
  if (size === 0) throw new HttpError(400, 'EMPTY_BODY', '请求体不能为空');
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
  } catch {
    throw new HttpError(400, 'INVALID_JSON', '请求体不是有效 JSON');
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'INVALID_BODY', '请求体必须是 JSON 对象');
  }
  return body;
}

export function setSecurityHeaders(response, isApi) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Content-Security-Policy', isApi
    ? "default-src 'none'; frame-ancestors 'none'"
    : "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
}

export function sendJson(response, status, payload, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(payload));
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  response.end(body);
}
