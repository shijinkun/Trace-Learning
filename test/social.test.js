import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { createSocial } from '../src/social.js';

const tenMinutes = 600_000;

// 每个用例独享内存和时钟。默认所有操作都落在同一毫秒内。
function setup(count = 3) {
  let now = Date.UTC(2026, 0, 1);
  const social = createSocial({ now: () => now });
  const users = Array.from({ length: count }, (_, i) => {
    const token = randomBytes(32).toString('hex');
    const call = (action, fields = {}) => social({ token, action, ...fields });
    const { me } = call('sync', { name: '同学' + (i + 1) });
    return {
      ...me, call,
      sync: roomId => call('sync', { roomId }),
      create: (...peers) => call('create', { title: '共读小组', peerIds: peers.map(peer => peer.id) }).active.id,
      send: (roomId, text, nonce = randomUUID()) => call('send', { roomId, text, nonce }),
      leave: roomId => call('leave', { roomId }),
      invite: roomId => {
        const { groupInvite } = call('groupInvite', { roomId });
        assert.equal(groupInvite.roomId, roomId);
        assert.match(groupInvite.code, /^[0-9a-f]{24}$/);
        assert.equal(groupInvite.expiresAt, now + tenMinutes);
        return groupInvite.code;
      },
      join: code => call('join', { code }),
    };
  });
  return { users, advance(ms) { now += ms; } };
}

function befriend(owner, peer) {
  const { code } = owner.call('invite').invite;
  const pending = peer.call('request', { code });
  assert.ok(pending.outgoing.some(p => p.id === owner.id));
  const state = owner.call('accept', { peerId: peer.id });
  assert.equal(state.friends.find(p => p.id === peer.id).roomId, state.active.id);
  assert.equal(peer.sync().friends.find(p => p.id === owner.id).roomId, state.active.id);
  return state.active.id;
}

function rejected(operation, code, status = 400) {
  assert.throws(operation, { name: 'HttpError', status, code });
}

const room = (state, id) => state.rooms.find(r => r.id === id);
function visible(state, id, texts) {
  assert.equal(state.active?.id, id);
  assert.deepEqual(state.active.messages.map(m => m.text), texts);
  assert.equal(room(state, id).lastText, texts.at(-1) ?? '');
}

function outside(user, id) {
  const state = user.sync(id);
  assert.equal(state.active, null);
  assert.equal(room(state, id), undefined);
  rejected(() => user.send(id, '无权发送'), 'ROOM_NOT_FOUND', 404);
  rejected(() => user.invite(id), 'ROOM_NOT_FOUND', 404);
  rejected(() => user.leave(id), 'ROOM_NOT_FOUND', 404);
}

test('真人讨论允许独自建群，也允许选择一至五名已确认的好友', () => {
  const { users: [owner, ...peers] } = setup(7);
  for (const peer of peers) befriend(owner, peer);
  for (let n = 0; n <= 5; n++) {
    const selected = peers.slice(0, n);
    const id = owner.create(...selected);
    const group = room(owner.sync(id), id);
    assert.equal(group.kind, 'group');
    assert.deepEqual(group.members.map(p => p.id).sort(), [owner, ...selected].map(p => p.id).sort());
    for (const peer of selected) visible(peer.sync(id), id, []);
  }
  rejected(() => owner.create(...peers), 'VALIDATION_ERROR');
  assert.equal(owner.sync().rooms.filter(r => r.kind === 'group').length, 6);
});

test('本人、重复好友、尚未确认的好友和陌生人不能混入初始成员', () => {
  const { users: [a, b, c, d] } = setup(4);
  befriend(a, b);
  c.call('request', { code: a.call('invite').invite.code });
  for (const other of [a, b, c, d]) rejected(() => a.create(b, other), 'VALIDATION_ERROR');
  assert.equal(a.sync().rooms.filter(r => r.kind === 'group').length, 0);
  a.call('reject', { peerId: c.id });
  assert.deepEqual(c.sync().outgoing, []);
});

test('好友码和群码用途隔离，私聊不允许生成群码，解除好友不影响共用群', () => {
  const { users: [a, b, c] } = setup();
  const group = a.create();
  const friendCode = a.call('invite').invite.code;
  const groupCode = a.invite(group);
  assert.notEqual(groupCode, friendCode);
  rejected(() => b.join(friendCode), 'GROUP_INVITE_INVALID');
  rejected(() => b.call('request', { code: groupCode }), 'INVITE_INVALID');
  assert.deepEqual(b.sync().rooms, []);
  assert.deepEqual(a.sync().incoming, []);
  b.call('request', { code: friendCode });
  rejected(() => c.call('request', { code: friendCode }), 'INVITE_INVALID');
  const direct = a.call('accept', { peerId: b.id }).active.id;
  assert.equal(room(b.sync(direct), direct).kind, 'direct');
  rejected(() => b.invite(direct), 'ROOM_NOT_FOUND', 404);
  a.send(direct, '私聊消息');
  visible(b.sync(direct), direct, ['私聊消息']);
  visible(b.join(groupCode), group, []);
  a.call('remove', { peerId: b.id });
  assert.deepEqual(b.sync().friends, []);
  outside(b, direct);
  visible(a.sync(group), group, []);
  visible(b.sync(group), group, []);
});

test('仅成员生成群码，其他成员和旁观者看不到该码，入群及发言重放不会重复生效', () => {
  const { users: [a, b, c, d] } = setup(4);
  const id = a.create();
  outside(c, id);
  visible(b.join(a.invite(id)), id, []);
  const code = b.invite(id);
  for (const who of [a, c, d]) {
    const state = who.sync(id);
    assert.ok(!state.groupInvite);
    assert.ok(!JSON.stringify(state).includes(code));
  }
  const joined = c.join(code);
  visible(joined, id, []);
  assert.ok(!JSON.stringify(joined).includes(code));
  assert.deepEqual(joined.friends, []);
  rejected(() => d.join(code), 'GROUP_INVITE_INVALID');
  rejected(() => c.join(code), 'GROUP_INVITE_INVALID');
  assert.equal(b.sync().groupInvite, null);
  outside(d, id);
  const nonce = randomUUID();
  c.send(id, '大家好', nonce);
  c.send(id, '大家好', nonce);
  const received = a.sync(id);
  visible(received, id, ['大家好']);
  assert.equal(received.active.messages[0].senderId, c.id);
  assert.equal(room(received, id).members.length, 3);
});

test('十分钟群码在到期前一毫秒可用，到期时即失效', () => {
  const { users: [a, b, c], advance } = setup();
  const id = a.create();
  const first = a.invite(id);
  advance(tenMinutes - 1);
  visible(b.join(first), id, []);
  const second = a.invite(id);
  advance(tenMinutes);
  rejected(() => c.join(second), 'GROUP_INVITE_INVALID');
  outside(c, id);
  assert.equal(room(a.sync(id), id).members.length, 2);
});

test('同毫秒加入前的消息与摘要均不可见，退群重入后只显示本次入群后的消息', () => {
  const { users: [a, b] } = setup(2);
  const id = a.create();
  const first = a.invite(id);
  a.send(id, '入群前');
  visible(b.join(first), id, []);
  visible(b.sync(id), id, []);
  assert.equal(room(b.sync(), id).lastText, '');
  b.send(id, '首次发言');
  visible(b.sync(id), id, ['首次发言']);
  b.leave(id);
  outside(b, id);
  a.send(id, '离群期间');
  visible(b.join(a.invite(id)), id, []);
  assert.equal(room(b.sync(), id).lastText, '');
  a.send(id, '重入后');
  visible(b.sync(id), id, ['重入后']);
  const retained = a.sync(id);
  visible(retained, id, ['入群前', '首次发言', '离群期间', '重入后']);
  assert.equal(new Set(retained.active.messages.map(m => m.createdAt)).size, 1);
});

test('创群人退出后剩余两人或一人仍可讨论，最后一人退出使未使用的群码失效', () => {
  const { users: [a, b, c] } = setup();
  const id = a.create();
  b.join(a.invite(id));
  c.join(a.invite(id));
  a.leave(id);
  outside(a, id);
  b.send(id, '两人讨论');
  visible(c.sync(id), id, ['两人讨论']);
  b.leave(id);
  c.send(id, '一人留守');
  visible(c.sync(id), id, ['两人讨论', '一人留守']);
  const stale = c.invite(id);
  c.leave(id);
  outside(c, id);
  rejected(() => a.join(stale), 'GROUP_INVITE_INVALID');
  assert.deepEqual(a.sync().rooms, []);
});

test('六人满员后无法加入第七人，腾出空位后可使用新群码加入', () => {
  const { users: [a, b, c, d, e, f, g] } = setup(7);
  const id = a.create();
  for (const user of [b, c, d, e]) visible(user.join(a.invite(id)), id, []);
  const spare = b.invite(id);
  visible(f.join(a.invite(id)), id, []);
  assert.equal(room(a.sync(id), id).members.length, 6);
  rejected(() => a.invite(id), 'GROUP_FULL', 409);
  rejected(() => g.join(spare), 'GROUP_INVITE_INVALID');
  outside(g, id);
  assert.equal(room(a.sync(id), id).members.length, 6);
  f.leave(id);
  rejected(() => g.join(spare), 'GROUP_INVITE_INVALID');
  visible(g.join(a.invite(id)), id, []);
  assert.equal(room(a.sync(id), id).members.length, 6);
});

test('更新或撤销自己的码不影响其他成员，在群成员误用邀请码不消耗名额', () => {
  const { users: [a, b, c] } = setup();
  const id = a.create();
  b.join(a.invite(id));
  const original = a.invite(id);
  const other = b.invite(id);
  const updated = a.invite(id);
  rejected(() => c.join(original), 'GROUP_INVITE_INVALID');
  rejected(() => a.join(other), 'ALREADY_IN_GROUP', 409);
  a.leave(id);
  rejected(() => c.join(updated), 'GROUP_INVITE_INVALID');
  visible(c.join(other), id, []);
});

test('群码生成触发限流时保留现有码，窗口结束后恢复', () => {
  const { users: [a, b], advance } = setup(2);
  const id = a.create();
  let code;
  for (let n = 0; n < 10; n++) code = a.invite(id);
  advance(59_001);
  assert.throws(() => a.invite(id), {
    status: 429, code: 'SOCIAL_RATE_LIMITED', headers: { 'Retry-After': '1' },
  });
  assert.equal(a.sync().groupInvite.code, code);
  visible(b.join(code), id, []);
  advance(999);
  a.invite(id);
});
