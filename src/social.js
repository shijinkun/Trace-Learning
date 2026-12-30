import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { HttpError, assertPlainObject } from './errors.js';

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const INVITE_TTL = 10 * MINUTE;
const LIMIT = { people: 384, rooms: 192, friends: 24, pending: 16, groups: 8, members: 6, history: 80 };
const fields = new Map(Object.entries({
  sync: ['name'], rename: ['name'], invite: [], request: ['code'],
  accept: ['peerId'], reject: ['peerId'], remove: ['peerId'],
  create: ['title', 'peerIds'], groupInvite: [], join: ['code'], leave: [],
  send: ['text', 'nonce', 'allowSummary'], summaryAccess: ['allowSummary'], summaryContext: []
}).map(([action, keys]) => [action, new Set(['action', 'token', 'roomId', ...keys])]));
const digest = value => createHash('sha256').update(value).digest('hex');
const reject = (status, code, message) => { throw new HttpError(status, code, message); };
const invalid = message => reject(400, 'VALIDATION_ERROR', message);
const full = () => reject(503, 'SOCIAL_CAPACITY', '讨论空间暂时已满，请稍后重试。');
const unavailable = () => reject(404, 'ROOM_NOT_FOUND', '会话不存在或已经结束，请刷新。');
const limit = () => reject(409, 'SOCIAL_LIMIT', '好友、待处理申请或小组已达上限，请先整理列表。');
const identify = ({ id, name }) => ({ id, name });
const codeOf = value => typeof value === 'string' && value.length <= 64 ? value.trim().toLowerCase() : '';
const groupFull = () => reject(409, 'GROUP_FULL', '这个小组已有 6 人。');
function checkGroupLimit(user) {
  if (user.rooms.size - user.friends.size >= LIMIT.groups) limit();
}

function readText(value, max, label, multiline = false) {
  const message = label + '应为 1 到 ' + max + ' 个字符。';
  if (typeof value !== 'string' || value.length > max * 2 + 16) invalid(message);
  const text = value.trim().replace(/\r\n?/g, '\n');
  if (!text.replace(/[\s\p{Cf}]/gu, '') || [...text].length > max ||
      /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{Cs}]/u.test(text) ||
      (!multiline && /[\t\n\u2028\u2029]/u.test(text))) invalid(message);
  if (/[0-9a-f]{64}/i.test(text)) invalid('请勿发送身份凭据。');
  return text;
}

// 仅在当前服务进程内共享。所有检查和变更在同一个同步调用中完成，不跨异步边界。
export function createSocial({ now = Date.now } = {}) {
  const people = new Map(), sessions = new Map(), codes = new Map(), rooms = new Map();
  const buckets = new Map(), groupCodes = new Map();
  let nextCleanup = 0;

  function throttle(key, max, time) {
    let bucket = buckets.get(key);
    if (!bucket || bucket.until <= time) {
      if (buckets.size >= 4096 && !bucket) full();
      buckets.set(key, bucket = { count: 0, until: time + MINUTE });
    }
    if (++bucket.count > max) throw new HttpError(429, 'SOCIAL_RATE_LIMITED',
      '操作太快，请稍后再试。', undefined, { 'Retry-After': String(Math.ceil((bucket.until - time) / 1000)) });
  }

  function cancelInvite(user) {
    if (user.invite) codes.delete(user.invite.code);
    user.invite = null;
  }

  function freshCode() {
    let code;
    do { code = randomBytes(12).toString('hex'); }
    while (codes.has(code) || groupCodes.has(code));
    return code;
  }

  // 每位成员各自持有一个临时入群码。更新或撤销某人的码不影响其他人。
  function cancelGroupInvite(user, roomId) {
    const invite = user.groupInvite;
    if (!invite || (roomId && invite.roomId !== roomId)) return;
    groupCodes.delete(invite.code);
    user.groupInvite = null;
  }

  function dropRequest(sender, target) {
    sender.outgoing.delete(target.id);
    target.incoming.delete(sender.id);
  }

  function closeRoom(room) {
    rooms.delete(room.id);
    for (const id of room.members.keys()) {
      const user = people.get(id);
      cancelGroupInvite(user, room.id);
      user.rooms.delete(room.id);
      if (room.kind === 'direct') {
        for (const other of room.members.keys()) if (other !== id) user.friends.delete(other);
      }
    }
  }

  function leave(user, room, time) {
    if (room.kind === 'direct' || room.members.size === 1 || room.updatedAt + DAY <= time) {
      closeRoom(room);
    } else {
      cancelGroupInvite(user, room.id);
      room.members.delete(user.id);
      user.rooms.delete(room.id);
      room.updatedAt = time;
    }
  }

  function cleanup(time) {
    if (time < nextCleanup) return;
    nextCleanup = time + MINUTE;
    for (const [key, bucket] of buckets) {
      if (bucket.until <= time) buckets.delete(key);
      else nextCleanup = Math.min(nextCleanup, bucket.until);
    }
    for (const user of people.values()) {
      if (user.expiresAt <= time) {
        cancelInvite(user);
        cancelGroupInvite(user);
        for (const id of user.outgoing) dropRequest(user, people.get(id));
        for (const id of user.incoming.keys()) dropRequest(people.get(id), user);
        for (const id of user.rooms) leave(user, rooms.get(id), time);
        sessions.delete(user.key);
        people.delete(user.id);
        continue;
      }
      nextCleanup = Math.min(nextCleanup, user.expiresAt);
      if (user.invite) {
        if (user.invite.expiresAt <= time) cancelInvite(user);
        else nextCleanup = Math.min(nextCleanup, user.invite.expiresAt);
      }
      if (user.groupInvite) {
        if (user.groupInvite.expiresAt <= time) cancelGroupInvite(user);
        else nextCleanup = Math.min(nextCleanup, user.groupInvite.expiresAt);
      }
      for (const [id, expiresAt] of user.incoming) {
        if (expiresAt <= time) dropRequest(people.get(id), user);
        else nextCleanup = Math.min(nextCleanup, expiresAt);
      }
    }
    for (const room of rooms.values()) {
      if (room.kind === 'group') {
        if (room.updatedAt + DAY <= time) { closeRoom(room); continue; }
        nextCleanup = Math.min(nextCleanup, room.updatedAt + DAY);
      }
      while (room.messages.length && room.messages[0].createdAt + DAY <= time) room.messages.shift();
      if (room.messages.length) nextCleanup = Math.min(nextCleanup, room.messages[0].createdAt + DAY);
    }
  }

  function newRoom(kind, title, members, time) {
    if (rooms.size >= LIMIT.rooms) full();
    // 记录每位成员加入时最后一条消息的序号。同一毫秒内的入群和发言也能严格区分。
    const room = {
      id: randomUUID(), kind, title, members: new Map(members.map(id => [id, 0])),
      updatedAt: time, sequence: 0, messages: []
    };
    rooms.set(room.id, room);
    for (const id of members) people.get(id).rooms.add(room.id);
    return room;
  }

  function visibleMessages(room, userId) {
    const cutoff = room.members.get(userId);
    return room.messages.filter(message => message.sequence > cutoff);
  }

  // 对外逐字段投影并复制。认证摘要、内部集合、他人的邀请码及消息去重标记都留在服务端。
  function snapshot(user, roomId) {
    const peer = id => identify(people.get(id));
    const summaries = [...user.rooms].map(id => {
      const room = rooms.get(id);
      const members = [...room.members.keys()].map(peer);
      const title = room.kind === 'direct' ? members.find(p => p.id !== user.id).name : room.title;
      const last = room.messages.at(-1);
      const text = last && last.sequence > room.members.get(user.id) ? last.text : '';
      return { id, kind: room.kind, title, members, updatedAt: room.updatedAt, lastText: text };
    }).sort((a, b) => b.updatedAt - a.updatedAt);
    const active = user.rooms.has(roomId) ? rooms.get(roomId) : null;
    return {
      me: identify(user), invite: user.invite ? { ...user.invite } : null,
      groupInvite: user.groupInvite ? { ...user.groupInvite } : null,
      incoming: [...user.incoming.keys()].map(peer), outgoing: [...user.outgoing].map(peer),
      friends: [...user.friends].map(([id, roomId]) => ({ ...peer(id), roomId })),
      rooms: summaries,
      active: active ? {
        id: active.id, messages: visibleMessages(active, user.id)
          .map(({ sequence, ...message }) => message)
      } : null
    };
  }

  return function social(body, clientKey = 'guest') {
    const time = now();
    cleanup(time);
    const address = digest(typeof clientKey === 'string' ? clientKey : 'guest');
    throttle('client:' + address, 600, time);
    assertPlainObject(body);
    const allowed = fields.get(body.action);
    if (!allowed || Object.keys(body).some(k => !allowed.has(k))) invalid('请检查好友操作及字段。');
    if (typeof body.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token)) invalid('请重新连接学习小组。');
    let { roomId } = body;
    if (roomId != null && (typeof roomId !== 'string' || roomId.length > 80)) invalid('会话编号不正确。');
    const key = digest(body.token);
    let user = sessions.get(key);
    if (!user) {
      if (body.action !== 'sync') reject(401, 'SOCIAL_SESSION_EXPIRED', '连接已过期，请重新连接。');
      const name = body.name === undefined ? '同学' : readText(body.name, 12, '昵称');
      throttle('new:' + address, 24, time);
      if (people.size >= LIMIT.people) full();
      user = {
        id: randomUUID(), key, name, expiresAt: time + DAY, invite: null, groupInvite: null,
        incoming: new Map(), outgoing: new Set(), friends: new Map(), rooms: new Set(), nonces: new Map()
      };
      people.set(user.id, user);
      sessions.set(key, user);
    }
    const { id } = user;
    if (body.action !== 'sync' && body.action !== 'send') throttle('edit:' + id, 60, time);
    switch (body.action) {
      case 'sync':
        // 轮询不覆盖后来通过 rename 设置的昵称。
        if (body.name !== undefined) readText(body.name, 12, '昵称');
        break;
      case 'rename':
        user.name = readText(body.name, 12, '昵称');
        break;
      case 'invite': {
        throttle('invite:' + id, 10, time);
        const code = freshCode();
        cancelInvite(user);
        user.invite = { code, expiresAt: time + INVITE_TTL };
        codes.set(code, user);
        break;
      }
      case 'request': {
        throttle('request:' + address, 40, time);
        const code = codeOf(body.code);
        const target = codes.get(code);
        if (!target || target.invite.expiresAt <= time)
          reject(400, 'INVITE_INVALID', '邀请码无效、已使用或已过期。');
        if (target === user) invalid('不能添加自己为好友。');
        if (user.friends.has(target.id) || user.outgoing.has(target.id) || user.incoming.has(target.id))
          reject(409, 'RELATION_EXISTS', '你们已是好友或有待处理的申请。');
        if (user.outgoing.size >= LIMIT.pending || target.incoming.size >= LIMIT.pending ||
            user.friends.size >= LIMIT.friends || target.friends.size >= LIMIT.friends) limit();
        cancelInvite(target);
        target.incoming.set(id, time + DAY);
        user.outgoing.add(target.id);
        break;
      }
      case 'accept':
      case 'reject': {
        const peer = people.get(body.peerId);
        if (!peer || !user.incoming.has(peer.id))
          reject(404, 'REQUEST_NOT_FOUND', '申请不存在或已处理。');
        if (body.action === 'accept') {
          if (user.friends.size >= LIMIT.friends || peer.friends.size >= LIMIT.friends) limit();
          roomId = newRoom('direct', '', [id, peer.id], time).id;
          user.friends.set(peer.id, roomId);
          peer.friends.set(id, roomId);
        }
        dropRequest(peer, user);
        break;
      }
      case 'remove': {
        const direct = user.friends.get(body.peerId);
        if (!direct) reject(404, 'FRIEND_NOT_FOUND', '好友关系不存在或已经解除。');
        closeRoom(rooms.get(direct));
        roomId = null;
        break;
      }
      case 'create': {
        const title = readText(body.title, 24, '小组名');
        const ids = body.peerIds === undefined ? [] : body.peerIds;
        if (!Array.isArray(ids) || ids.length >= LIMIT.members ||
            new Set(ids).size !== ids.length || ids.some(peer => !user.friends.has(peer)))
          invalid('最多选择 5 位不同的好友，也可以先建组再邀请。');
        const members = [id, ...ids];
        for (const member of members) checkGroupLimit(people.get(member));
        roomId = newRoom('group', title, members, time).id;
        break;
      }
      case 'groupInvite': {
        const room = rooms.get(roomId);
        if (!room?.members.has(id) || room.kind !== 'group') unavailable();
        if (room.members.size >= LIMIT.members) groupFull();
        throttle('groupInvite:' + id, 10, time);
        const code = freshCode();
        cancelGroupInvite(user);
        user.groupInvite = { roomId, code, expiresAt: time + INVITE_TTL };
        groupCodes.set(code, user);
        room.updatedAt = time;
        break;
      }
      case 'join': {
        throttle('join:' + address, 40, time);
        const issuer = groupCodes.get(codeOf(body.code));
        const invitation = issuer?.groupInvite;
        const room = rooms.get(invitation?.roomId);
        if (!invitation || invitation.expiresAt <= time || room?.kind !== 'group' || !room.members.has(issuer.id))
          reject(400, 'GROUP_INVITE_INVALID', '入群码无效、已使用或已过期，请联系组员重新生成。');
        if (room.members.has(id)) reject(409, 'ALREADY_IN_GROUP', '你已经在这个小组里了。');
        if (room.members.size >= LIMIT.members) groupFull();
        checkGroupLimit(user);
        roomId = room.id;
        room.members.set(id, room.sequence);
        user.rooms.add(roomId);
        room.updatedAt = time;
        cancelGroupInvite(issuer);
        if (room.members.size === LIMIT.members) {
          for (const member of room.members.keys()) cancelGroupInvite(people.get(member), roomId);
        }
        break;
      }
      case 'leave': {
        const room = rooms.get(roomId);
        if (!room?.members.has(id) || room.kind !== 'group') unavailable();
        leave(user, room, time);
        roomId = null;
        break;
      }
      case 'summaryAccess': {
        const room = rooms.get(roomId);
        if (!room?.members.has(id)) unavailable();
        if (typeof body.allowSummary !== 'boolean') invalid('请选择是否授权总结。');
        for (const message of visibleMessages(room, id)) {
          if (message.senderId === id) message.allowSummary = body.allowSummary;
        }
        break;
      }
      case 'summaryContext': {
        const room = rooms.get(roomId);
        if (!room?.members.has(id)) unavailable();
        return { messages: visibleMessages(room, id)
          .filter(message => message.allowSummary === true).slice(-24)
          .map(({ id, senderId, text, allowSummary }) => ({ id, senderId, text, allowSummary })) };
      }
      case 'send': {
        const room = rooms.get(roomId);
        if (!room?.members.has(id)) unavailable();
        if (Object.hasOwn(body, 'allowSummary') && typeof body.allowSummary !== 'boolean')
          invalid('请选择是否授权总结。');
        const text = readText(body.text, 800, '消息', true);
        if (typeof body.nonce !== 'string' ||
            !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.nonce))
          invalid('消息标识无效，请重试。');
        const nonce = body.nonce.toLowerCase();
        if (user.nonces.get(nonce) > time) break;
        throttle('send:' + id, 100, time);
        if (user.nonces.size >= 256) user.nonces.delete(user.nonces.keys().next().value);
        user.nonces.set(nonce, time + DAY);
        room.messages.push({
          id: randomUUID(), senderId: id, name: user.name, text, createdAt: time,
          sequence: ++room.sequence, allowSummary: body.allowSummary === true
        });
        if (room.messages.length > LIMIT.history) room.messages.shift();
        room.updatedAt = time;
        break;
      }
    }
    user.expiresAt = time + DAY;
    return snapshot(user, roomId);
  };
}
