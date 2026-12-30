export class HttpError extends Error {
  constructor(status, code, message, details, headers = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.headers = headers;
  }
}

export function assertPlainObject(value, message = '请求体必须是 JSON 对象') {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'INVALID_BODY', message);
  }
}

export function assertAllowedKeys(value, allowed, message = '包含不支持的字段') {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      throw new HttpError(400, 'UNKNOWN_FIELD', message, { field: key });
    }
  }
}
