import { createSocialClient } from './social-client.js';

function el(tag, classes = '', text) {
  const node = document.createElement(tag);
  if (classes) node.className = classes.split(' ').map(c => 'soc-' + c).join(' ');
  if (text !== undefined) node.textContent = text;
  return node;
}

function stack(tag, classes, ...children) {
  const node = el(tag, classes);
  node.append(...children);
  return node;
}

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'soc-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}

function button(text, type = '', fn, symbol) {
  const node = el('button', type ? 'btn ' + type : 'btn');
  node.type = fn ? 'button' : 'submit';
  if (fn) node.addEventListener('click', fn);
  if (symbol) node.append(icon(symbol));
  node.append(text);
  return node;
}

function field(label, placeholder, maximum) {
  const input = el('input', 'input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.required = true;
  input.maxLength = maximum;
  input.placeholder = placeholder;
  input.setAttribute('aria-label', label);
  return input;
}

function formSubmit(form, submit) {
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!e.submitter?.disabled) submit();
  });
  return form;
}

function avatar(name, key, group = false) {
  const mark = el('span', 'avatar');
  mark.setAttribute('aria-hidden', 'true');
  let hue = 0;
  for (const ch of String(key)) hue = (hue * 31 + ch.codePointAt(0)) % 5;
  mark.dataset.hue = String(hue);
  if (group) mark.append(icon('pair'));
  else mark.textContent = Array.from(name || '芽')[0].toUpperCase();
  return mark;
}

const faces = () => stack('div', 'faces', avatar('林', 'a'), avatar('禾', 'b'), avatar('夏', 'c'));
const minor = text => el('p', 'minor', text);
const textPair = (name, note) => stack('div', 'text', el('div', 'name', name), el('div', 'minor', note));
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });

function changeText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

// 保留同一条讨论、申请和消息的节点，轮询不会清空输入框或把列表滚回顶部。
function reconcile(parent, items, render) {
  const existing = new Map(Array.from(parent.children, child => [child.dataset.key, child]));
  let cursor = parent.firstElementChild;
  for (const item of items) {
    const key = String(item.id);
    const previous = existing.get(key);
    const node = render(item, previous);
    node.dataset.key = key;
    if (node !== cursor) parent.insertBefore(node, cursor);
    else cursor = cursor.nextElementSibling;
    if (previous && previous !== node) {
      if (previous === cursor) cursor = cursor.nextElementSibling;
      previous.remove();
    }
    existing.delete(key);
  }
  for (const stale of existing.values()) stale.remove();
}

export function mountSocial(root) {
  let running = false;
  let model = null;
  let owner = null;
  let room = null;
  let selecting = '';
  let dialogState = null;
  let noticeTimer;
  const drafts = new Map();
  const pending = new Set();
  const lastSeen = new Map();
  const unread = new Set();
  const client = createSocialClient({ onChange: render, onError: text => feedback(text, true) });

  const view = document.createElement('div');
  view.className = 'soc';
  const notice = el('div', 'notice');
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  const page = el('div', 'body');
  const dialog = el('dialog', 'dialog');
  const dialogTitle = el('h3');
  const close = button('', 'plain small', () => dialog.close(), 'close');
  close.setAttribute('aria-label', '关闭');
  const content = el('div', 'dialog-content');
  const errorLine = el('div', 'dialog-error');
  errorLine.setAttribute('role', 'status');
  dialog.append(stack('div', 'dialog-body', stack('div', 'dialog-head', dialogTitle, close), content, errorLine));
  dialog.addEventListener('close', () => { if (!dialog.open) clearDialog(); });
  view.append(notice, page, dialog);
  root.replaceChildren(view);

  function clearDialog() {
    clearInterval(dialogState?.timer);
    dialogState = null;
    content.replaceChildren();
    errorLine.textContent = '';
  }

  function modal(title, ...children) {
    clearDialog();
    dialogState = {};
    dialogTitle.textContent = title;
    dialog.setAttribute('aria-label', title);
    content.append(...children);
    if (!dialog.open) dialog.showModal();
    if (!window.matchMedia('(pointer: coarse)').matches) {
      content.querySelector('input:not([type="checkbox"])')?.focus({ preventScroll: true });
    }
    return dialogState;
  }

  function feedback(text, error = false) {
    if (!running) return;
    if (dialog.open) {
      errorLine.textContent = text;
      return;
    }
    clearTimeout(noticeTimer);
    notice.dataset.error = String(error);
    notice.textContent = text;
    notice.hidden = !text;
    if (text) noticeTimer = setTimeout(() => { notice.hidden = true; }, error ? 12000 : 4500);
  }

  async function perform(trigger, action, fields = {}, after, progress = '处理中…') {
    if (!running || trigger.disabled || pending.has(trigger)) return;
    pending.add(trigger);
    const old = Array.from(trigger.childNodes);
    trigger.disabled = true;
    trigger.textContent = progress;
    const currentDialog = dialog.open ? dialogState : null;
    if (currentDialog) errorLine.textContent = '';
    try {
      const next = await client.act(action, fields);
      if (running && (!currentDialog || (dialog.open && currentDialog === dialogState))) after?.(next);
    } catch (error) {
      feedback(error.message || '操作没有完成，请重试。', true);
    } finally {
      pending.delete(trigger);
      trigger.disabled = false;
      trigger.replaceChildren(...old);
    }
  }

  // 初次进入必须主动命名，自动同步前不收集昵称。
  function welcome() {
    const name = field('你的昵称', '输入昵称，最多 12 个字', 12);
    const enter = button('进入真人讨论', 'primary', null, 'arrow');
    const story = stack('div', 'story', el('span', 'eyebrow', '一起自习'),
      el('h2', '', '把同学带进学习小组'),
      el('p', '', '先创建小组，把群码发给同学，最多 6 人一起讨论。想单独聊，也可以交换好友码。'),
      faces(), minor('发言默认不参与 AI 复盘。你可以在会话里授权自己的发言。'));
    const form = stack('form', 'entry', el('label', '', '你希望大家怎么称呼你？'), name, enter,
      minor('此浏览器会记住你的身份。服务器仅保留最近 80 条消息，最长 24 小时。服务休眠或重启后，好友与记录可能消失。请勿发送隐私信息。'));
    formSubmit(form, () => {
      if (!name.value.trim()) { name.focus(); return feedback('请输入昵称。', true); }
      perform(enter, 'sync', { name: name.value.trim() }, () => feedback('已进入真人讨论。'), '正在进入…');
    });
    return stack('section', 'welcome', story, form);
  }

  function rename() {
    const input = field('修改昵称', '请输入新昵称', 12);
    input.value = model.me.name;
    const save = button('保存昵称', 'primary');
    modal('修改昵称', formSubmit(stack('form', 'stack', input, save), () => {
      if (!input.value.trim()) return feedback('昵称不能为空。', true);
      perform(save, 'rename', { name: input.value.trim() }, () => dialog.close());
    }));
    input.select();
  }

  // 两类邀请码共享倒计时和复制交互，群码单独校验所属小组。
  function codeCard(groupId) {
    const label = groupId ? '群码' : '好友码';
    const current = () => groupId
      ? (model?.groupInvite?.roomId === groupId ? model.groupInvite : null)
      : model?.invite;
    const own = el('code', '', '');
    const hint = minor('');
    const copy = button('复制' + label, 'primary small', async () => {
      const value = current();
      if (!value || value.expiresAt <= Date.now()) return feedback(label + '已失效，请重新生成。', true);
      try {
        await navigator.clipboard.writeText(value.code);
        feedback('已复制，请私下发给想添加的同学。');
      } catch {
        const range = document.createRange();
        range.selectNodeContents(own);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        feedback('已选中好友码，请手动复制。');
      }
    }, 'paste');
    const generate = button('生成' + label, 'small', () => {
      perform(generate, groupId ? 'groupInvite' : 'invite', groupId ? { roomId: groupId } : {},
        () => feedback('请将' + label + '私下发给一位同学。'));
    });
    const codebox = stack('div', 'codebox', own, hint, stack('div', 'actions', copy, generate));
    let previousCode = null;
    function refresh() {
      const value = current();
      const left = Math.ceil(((value?.expiresAt || 0) - Date.now()) / 1000);
      const valid = left > 0;
      own.hidden = copy.hidden = !valid;
      changeText(own, valid ? value.code : '');
      if (previousCode && !valid) {
        feedback(!groupId && model?.incoming?.length ? '收到了好友申请，请关闭窗口后确认。' : label + '已使用或已过期。');
      }
      previousCode = valid ? value.code : null;
      const time = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      changeText(hint, valid ? '限用一次 · 剩余 ' + time + ' · 重新生成后旧码失效' : '生成一个 10 分钟有效的单次' + label + '。');
      if (!pending.has(generate)) changeText(generate, valid ? '重新生成' : '生成' + label);
    }
    return { codebox, refresh, generate };
  }

  function friendsDialog() {
    const card = codeCard();
    const peer = field('对方的好友码', '粘贴同学发来的 24 位好友码', 80);
    peer.spellcheck = false;
    peer.autocapitalize = 'off';
    const submit = button('发送好友申请', 'primary', null, 'send');
    const form = formSubmit(stack('form', 'stack', el('label', '', '我有同学的好友码'), peer, submit), () => {
      const code = peer.value.trim().replace(/\s+/g, '').toLowerCase();
      if (!/^[a-f0-9]{24}$/.test(code)) return feedback('请核对好友码，共 24 位数字或字母 a–f。', true);
      if (code === model.invite?.code?.toLowerCase()) return feedback('请填写同学的好友码。', true);
      perform(submit, 'request', { code }, () => {
        dialog.close();
        feedback('申请已发送，请等同学确认。');
      }, '正在发送…');
    });
    const d = modal('添加好友', el('label', '', '我的好友码'), card.codebox, form);
    d.refresh = card.refresh;
    d.refresh();
    d.timer = setInterval(d.refresh, 1000);
  }

  function inviteGroup(id) {
    const card = codeCard(id);
    const d = modal('邀请同学', el('strong', 'name', model.rooms.find(r => r.id === id)?.title),
      minor('让同学在“真人讨论”里点“加入小组”，输入群码即可。每邀请一人都需要新群码。'),
      card.codebox, minor('新成员只能看到加入后的消息。请勿公开群码。'));
    d.refresh = () => {
      const group = model.rooms.find(r => r.id === id);
      if (!group || group.members.length >= 6) {
        dialog.close();
        return feedback(group ? '小组已满 6 人。' : '该小组已失效。');
      }
      card.refresh();
    };
    d.timer = setInterval(d.refresh, 1000);
    d.refresh();
    const invite = model.groupInvite;
    if (dialog.open && (invite?.roomId !== id || invite.expiresAt <= Date.now())) card.generate.click();
  }

  function openGroup(result, created) {
    const group = result.rooms.find(r => r.kind === 'group' && r.id === result.active?.id);
    dialog.close();
    if (!group) return feedback('小组信息已变化，请刷新列表核对。', true);
    if (window.innerWidth < 720) panel.scrollIntoView({ block: 'nearest' });
    feedback((created ? '已创建“' : '已加入“') + group.title + '”。');
    if (created && group.members.length === 1) inviteGroup(group.id);
  }

  function joinGroup() {
    const input = field('群码', '粘贴同学发来的 24 位群码', 80);
    input.spellcheck = false;
    input.autocapitalize = 'off';
    const submit = button('确认加入', 'primary', null, 'pair');
    modal('加入小组', formSubmit(stack('form', 'stack', el('label', '', '输入群码'), input,
      minor('群码由小组成员点击“邀请同学”生成。加入后，组内同学就能看到你的昵称。'), submit), () => {
      const code = input.value.replace(/\s+/g, '').toLowerCase();
      if (!/^[a-f0-9]{24}$/.test(code)) return feedback('请核对群码，共 24 位数字或字母 a–f。', true);
      if (model.invite?.code === code) return feedback('这是你的好友码，请填写同学发来的群码。', true);
      perform(submit, 'join', { code }, result => openGroup(result, false), '正在加入…');
    }));
  }

  function createGroup() {
    const name = field('群名称', '例如，高数期末互助组', 24);
    name.value = model.me.name + '的学习小组';
    const picks = el('div', 'picks');
    const submit = button('确认创建', 'primary', null, 'pair');
    const picked = () => Array.from(picks.querySelectorAll('input:checked'), n => n.value);
    const label = el('label');
    function count() {
      const total = picked().length;
      picks.hidden = label.hidden = !model.friends.length;
      label.textContent = '邀请好友（可选） · 已选 ' + total + ' / 5';
      for (const node of picks.querySelectorAll('input')) node.disabled = !node.checked && total >= 5;
    }
    picks.addEventListener('change', count);
    const form = formSubmit(stack('form', 'stack', el('label', '', '群名称'), name, label, picks,
      minor('可以先建组，再分享群码。勾选的好友会直接加入，请先征得同意。'), submit), () => {
      const peerIds = picked();
      if (!name.value.trim()) return feedback('请给小组取一个名字。', true);
      if (peerIds.length > 5) return feedback('最多选择 5 位好友。', true);
      perform(submit, 'create', { title: name.value.trim(), peerIds }, result => openGroup(result, true), '正在创建…');
    });
    const d = modal('创建小组', form);
    name.select();
    d.refresh = () => {
      reconcile(picks, model.friends, (peer, existing) => {
        if (existing) {
          changeText(existing.lastElementChild, peer.name);
          return existing;
        }
        const check = el('input');
        check.type = 'checkbox';
        check.value = peer.id;
        return stack('label', 'pick', check, avatar(peer.name, peer.id), el('span', 'name', peer.name));
      });
      count();
    };
    d.refresh();
  }

  function manage(r) {
    const group = r.kind === 'group';
    const peer = model.friends.find(f => f.roomId === r.id);
    const action = group ? '退出群聊' : '删除好友';
    const title = group ? r.title : (peer?.name || r.title);
    const note = group
      ? (r.members.length === 1 ? '你是最后一名成员。退出后，小组和聊天记录都会清空。' : '退出后需要新的群码才能重新加入，之前的消息将不再可见。')
      : '双方将从好友列表中移除，不能再继续私聊。共同加入的群聊不受影响。';
    const cancel = button('取消', '', () => dialog.close());
    const confirm = button('确认' + action, 'danger', () => {
      if (!group && !peer) return feedback('这位同学已不在好友列表中。', true);
      perform(confirm, group ? 'leave' : 'remove', group ? { roomId: r.id } : { peerId: peer.id },
        () => {
          drafts.delete(r.id);
          dialog.close();
          feedback(group ? '已退出群聊。' : '已删除好友。');
        });
    });
    const d = modal(action, el('strong', 'name', title), minor(note), stack('div', 'actions', cancel, confirm));
    d.refresh = () => {
      if (!model.rooms.some(item => item.id === r.id)) dialog.close();
    };
    cancel.focus();
  }

  const identity = el('div', 'identity');
  const requests = el('div', 'requests');
  const rooms = el('div', 'rooms');
  const listTitle = el('div', 'list-title');
  const emptyList = minor('你的私聊和小组会显示在这里。');
  const incomingTitle = el('div', 'list-title', '好友申请');
  const rail = stack('aside', 'rail', identity, stack('div', 'actions',
    button('创建小组', 'primary', createGroup, 'plus'), button('加入小组', '', joinGroup, 'pair'),
    button('加好友', 'plain', friendsDialog, 'plus')),
    incomingTitle, requests, listTitle, rooms, emptyList,
    minor('服务器临时保存最近 80 条消息，最长 24 小时。服务休眠或重启后记录可能清空。'));
  const empty = stack('div', 'empty', faces(), el('h3', '', '邀请同学，开始讨论'),
    minor('直接创建小组，发群码邀请同学。有群码的同学可以直接加入，无需先加好友。'),
    stack('div', 'actions', button('发起讨论', 'primary', createGroup, 'plus'), button('输入群码', '', joinGroup)),
    minor('和同学各自授权发言后，可以请团子总结讨论、提出建议。'));
  const panel = stack('section', 'panel', empty);
  const desk = stack('section', 'desk', rail, panel);

  function renderRequest(item, existing) {
    const { incoming, id, name } = item;
    if (existing?.dataset.incoming === String(incoming)) {
      changeText(existing.querySelector('.soc-name'), name);
      return existing;
    }
    const node = stack('div', 'request', textPair(name, incoming ? '想和你成为好友' : '等待对方同意'));
    node.dataset.incoming = String(incoming);
    if (incoming) {
      let processing = false;
      for (const [action, label] of [['accept', '同意'], ['reject', '拒绝']]) {
        const b = button(label, action === 'accept' ? 'primary small' : 'plain small', async () => {
          if (processing) return;
          processing = true;
          await perform(b, action, { peerId: id }, () => {
            feedback(action === 'accept' ? '已添加好友。' : '已拒绝申请。');
          }, '…');
          processing = false;
        });
        node.append(b);
      }
    }
    return node;
  }

  async function choose(id) {
    if (!running || selecting) return;
    if (room?.id === id) {
      if (window.innerWidth < 720) panel.scrollIntoView({ block: 'nearest' });
      else room.input.focus();
      return;
    }
    selecting = id;
    if (room) room.input.readOnly = true;
    panel.setAttribute('aria-busy', 'true');
    try {
      await client.select(id);
      if (running && room?.id === id && window.innerWidth < 720) panel.scrollIntoView({ block: 'nearest' });
    } catch (e) { feedback(e.message, true); }
    finally {
      selecting = '';
      if (room) room.input.readOnly = false;
      panel.removeAttribute('aria-busy');
    }
  }

  function titleFor(r) {
    if (r.kind === 'group') return r.title;
    return model.friends.find(friend => friend.roomId === r.id)?.name ||
      r.members.find(member => member.id !== owner)?.name || r.title;
  }

  function renderRoom(r, existing) {
    const title = titleFor(r);
    const group = r.kind === 'group';
    const node = existing || el('button', 'room');
    if (!existing) {
      node.type = 'button';
      node.addEventListener('click', () => choose(r.id));
      node.append(avatar(title, r.id, group), textPair('', ''), el('time'));
    }
    const active = model.active?.id === r.id;
    node.setAttribute('aria-current', String(active));
    const stamp = JSON.stringify([r.updatedAt, r.lastText]);
    if (active) unread.delete(r.id);
    else if (lastSeen.has(r.id) && lastSeen.get(r.id) !== stamp) unread.add(r.id);
    lastSeen.set(r.id, stamp);
    if (!group) changeText(node.firstElementChild, Array.from(title)[0]?.toUpperCase() || '芽');
    changeText(node.querySelector('.soc-name'), title);
    changeText(node.querySelector('.soc-minor'), (unread.has(r.id) ? '新消息 · ' : '') +
      (r.lastText || (group ? r.members.length + ' 人讨论群' : '打声招呼吧')));
    changeText(node.lastElementChild, r.updatedAt ? clock.format(r.updatedAt) : '');
    return node;
  }

  function reviewDialog(id) {
    const current = () => model?.active?.id === id ? model.active.messages : [];
    const allowed = () => current().filter(m => m.allowSummary).slice(-24);
    const stats = el('strong', 'review-stats');
    const hint = minor('');
    const grant = button('授权我的发言', 'small', () => setAccess(true));
    const revoke = button('撤回授权', 'plain small', () => setAccess(false));
    const status = el('div', 'review-status');
    status.setAttribute('role','status');
    const start = button('确认发送并生成复盘', 'primary', runReview, 'spark');
    const preview = el('details', 'preview');
    const items = el('div', 'preview-items');
    preview.append(el('summary','','查看本次发言'), items);
    const card = stack('div','review-card', el('strong','','我的发言'), hint,
      stack('div','actions',grant,revoke));
    const d = modal('总结与建议', stack('div','review-grid', stats,
      minor('至少两位同学各有一条授权发言，即可整理讨论要点、待解问题和下一步建议。'),
      card, preview, minor('确认后会将已授权且你可见的最近 24 条发言发给 DeepSeek，每条最多 240 字。昵称换为代号，正文仍可能含个人信息。请先核对，避免发送隐私。'), start, status));
    const active = () => running && dialog.open && dialogState === d && model?.active?.id === id;
    let busy = false, previous = '';
    function setAccess(value) {
      if (busy) return;
      const trigger = value ? grant : revoke;
      busy = true;
      start.disabled = true;
      const other = value ? revoke : grant;
      other.disabled = true;
      perform(trigger, 'summaryAccess', {roomId:id, allowSummary:value}, () => {
        status.textContent = value ? '你的现有发言已授权。新发言默认不参与。' : '已撤回。已发送的复盘请求无法撤回。';
      }).finally(() => {
        busy = false;
        other.disabled = false;
        if (active()) d.refresh();
      });
    }
    d.refresh = () => {
      if (!active()) return dialog.close();
      const mine = current().filter(m => m.senderId === owner);
      const yes = mine.filter(m => m.allowSummary).length;
      const list = allowed(), speakers = new Set(list.map(m => m.senderId)).size;
      changeText(stats, speakers + ' 位同学 · ' + list.length + ' 条可复盘发言');
      changeText(hint, mine.length ? '本人已授权 ' + yes + ' / ' + mine.length + ' 条。授权后，本会话成员可将这些发言交给 DeepSeek 复盘。' : '发言后，你可以在此授权本人的消息。');
      grant.hidden = yes === mine.length;
      revoke.hidden = !yes;
      start.disabled = busy || speakers < 2;
      preview.hidden = !list.length;
      const key = list.map(m => m.id).join(',');
      if (key !== previous) {
        previous = key;
        items.replaceChildren(...list.map(m => minor((m.senderId === owner ? '我' : m.name) + ' · ' + m.text)));
      }
    };
    d.refresh();
    async function runReview() {
      if (busy || start.disabled || !active()) return;
      busy = true;
      start.disabled = grant.disabled = revoke.disabled = true;
      errorLine.textContent = '';
      status.textContent = '团子正在整理讨论，通常需要几秒钟…';
      try {
        const result = await client.review(id);
        if (!active()) return;
        showReview(result, id);
      } catch (err) {
        if (!active()) return;
        status.textContent = '';
        feedback(err.message, true);
        busy = false;
        grant.disabled = revoke.disabled = false;
        d.refresh();
      }
    }
  }

  function showReview(result, id) {
    const list = el('ol','advice');
    for (const tip of result.advice) list.append(el('li','',tip));
    const lines = ['【讨论复盘】', result.summary, '待解问题', result.open, '下一步建议',
      ...result.advice.map((s,i) => (i + 1) + '. ' + s)];
    const copy = button('复制复盘', 'primary small', async () => {
      try { await navigator.clipboard.writeText(lines.join('\n')); copy.textContent = '已复制'; }
      catch { feedback('请选中文字手动复制。', true); }
    },'paste');
    const next = button('带回讨论', 'small', () => {
      if (room?.id !== id) return;
      const draft = ['我们接下来可以试试', ...result.advice.map((s,i) => (i + 1) + '. ' + s)].join('\n');
      const text = [room.input.value.trim(),draft].filter(Boolean).join('\n');
      if (text.length > room.input.maxLength) return feedback('草稿较长，请先复制复盘，选取需要的内容。', true);
      room.input.value = text;
      room.input.dispatchEvent(new Event('input'));
      dialog.close();
      room.input.focus();
    });
    const d = modal('讨论复盘',stack('div','review-grid',
      el('strong','review-stats',(result.mode === 'deepseek' ? '团子 · DeepSeek' : '本地规则整理 · 未取得 AI 结果') + ' · ' + result.count + ' 条发言'),
      stack('div','review-card',el('strong','','讨论要点'),el('p','',result.summary)),
      stack('div','review-card question',el('strong','','待解问题'),el('p','',result.open)),
      stack('div','review-card next',el('strong','','下一步建议'),list),
      minor('仅自己可见，请核对后使用。“带回讨论”只会把建议填入输入框。'),
      stack('div','actions',copy,next)));
    dialog.scrollTop = 0;
    d.refresh = () => { if (model?.active?.id !== id) dialog.close(); };
  }

  function makeChat(id) {
    const topic = el('div', 'topic');
    const feed = el('div', 'feed');
    feed.setAttribute('role', 'log');
    feed.setAttribute('aria-label', '讨论内容');
    feed.setAttribute('aria-live', 'polite');
    feed.tabIndex = 0;
    const blank = minor('说说你想和大家一起解决的问题吧。');
    const bottom = () => {
      feed.scrollTop = feed.scrollHeight;
      jump.hidden = true;
    };
    const nearBottom = () => feed.scrollHeight - feed.scrollTop - feed.clientHeight < 48;
    const jump = button('查看新消息', 'small jump', bottom);
    jump.hidden = true;
    feed.addEventListener('scroll', () => { if (nearBottom()) jump.hidden = true; });
    const input = el('textarea', 'input');
    input.maxLength = 800;
    input.rows = 2;
    input.value = drafts.get(id) || '';
    const send = button('发送', 'primary', null, 'send');
    const consent = el('input');
    consent.type = 'checkbox';
    const footer = stack('label', 'consent',consent, el('span','','允许本条用于 DeepSeek 复盘'));
    const scope = minor('');
    const strip = stack('div','review-strip',scope,button('总结与建议','small',() => reviewDialog(id),'spark'));
    const composer = stack('form', 'composer', input, stack('div', 'compose-row', footer, send));
    const chat = stack('div', 'chat', topic, strip, feed, jump, composer);
    input.addEventListener('input', () => {
      if (input.value) drafts.set(id, input.value);
      else drafts.delete(id);
    });
    let composing = false;
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { composing = false; });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && !composing) {
        if (window.matchMedia('(pointer: coarse)').matches) return;
        e.preventDefault();
        if (!e.repeat && !send.disabled) composer.requestSubmit();
      }
    });
    formSubmit(composer, () => {
      const raw = input.value;
      if (model?.active?.id !== id || room?.id !== id || selecting || composing || send.disabled) return;
      if (!raw.trim()) { input.focus(); return feedback('先写一句要发送的内容。', true); }
      perform(send, 'send', { text: raw.trim(), roomId: id, allowSummary: consent.checked }, () => {
        if (drafts.get(id) === raw) drafts.delete(id);
        if (room?.input !== input) return;
        if (input.value === raw) input.value = '';
        consent.checked = false;
        bottom();
        if (document.activeElement === send) input.focus({ preventScroll: true });
      }, '发送中…');
    });

    let topicKey = '';
    let tailId = '';
    function renderFeed(r, messages) {
      const allowed = messages.filter(m => m.allowSummary).slice(-24);
      const people = new Set(allowed.map(m => m.senderId)).size;
      changeText(scope, people >= 2 ? people + ' 人已授权 · 可复盘 ' + allowed.length + ' 条发言' :
        '团子复盘 · ' + people + '/2 人已授权');
      const title = titleFor(r);
      const group = r.kind === 'group';
      const nextKey = JSON.stringify([title, r.members]);
      if (topicKey !== nextKey) {
        topicKey = nextKey;
        const sub = group
          ? r.members.length + ' 人 · ' + r.members.map(m => m.id === owner ? '我' : m.name).join('、')
          : '一对一讨论';
        topic.replaceChildren(avatar(title, id, group), textPair(title, sub),
          ...(group && r.members.length < 6 ? [button('邀请同学', 'primary small', () => inviteGroup(id))] : []),
          button(group ? '退出群聊' : '删除好友', 'plain small', () => manage(r)));
        input.placeholder = '发给' + title + '…';
        input.setAttribute('aria-label', '发给' + title + '的消息');
      }
      if (!messages.length) {
        if (!feed.contains(blank)) feed.replaceChildren(blank);
        tailId = '';
        return;
      }
      const stick = !tailId || nearBottom();
      const newest = messages[messages.length - 1].id;
      reconcile(feed, messages, (message, existing) => {
        const mine = message.senderId === owner;
        const label = (mine ? '我' : message.name) + ' · ' + clock.format(message.createdAt) + (message.allowSummary ? ' · 已授权' : '');
        if (existing) { changeText(existing.firstElementChild, label); return existing; }
        return stack('div', mine ? 'bubble mine' : 'bubble',
          el('div', 'meta', label),
          el('p', '', message.text));
      });
      if (newest !== tailId) {
        if (stick) bottom();
        else jump.hidden = false;
      }
      tailId = newest;
    }
    panel.replaceChildren(chat);
    return { id, input, renderFeed };
  }

  function render(next) {
    if (!running) return;
    model = next;
    if (!next || next.me.id !== owner) {
      if (dialog.open) dialog.close();
      drafts.clear();
      lastSeen.clear();
      unread.clear();
      rooms.replaceChildren();
      requests.replaceChildren();
      panel.replaceChildren(empty);
      room = null;
      owner = next?.me.id || null;
      page.replaceChildren(next ? desk : welcome());
    }
    if (!next) return;
    if (page.firstChild !== desk) page.replaceChildren(desk);
    if (!identity.firstChild || identity.dataset.name !== next.me.name) {
      identity.dataset.name = next.me.name;
      identity.replaceChildren(avatar(next.me.name, owner), textPair(next.me.name, '我的昵称'),
        button('修改', 'plain small', rename, 'edit'));
    }
    const incoming = next.incoming.map(peer => ({ ...peer, incoming: true }));
    const outgoing = next.outgoing.map(peer => ({ ...peer, incoming: false }));
    incomingTitle.hidden = requests.hidden = !incoming.length && !outgoing.length;
    reconcile(requests, [...incoming, ...outgoing], renderRequest);
    changeText(listTitle, '讨论 · ' + next.rooms.length);
    emptyList.hidden = !!next.rooms.length;
    reconcile(rooms, next.rooms, renderRoom);
    const valid = new Set(next.rooms.map(item => item.id));
    for (const id of drafts.keys()) if (!valid.has(id)) drafts.delete(id);
    for (const id of lastSeen.keys()) if (!valid.has(id)) { lastSeen.delete(id); unread.delete(id); }
    const current = next.rooms.find(r => r.id === next.active?.id);
    if (!current) {
      if (room || panel.firstChild !== empty) panel.replaceChildren(empty);
      room = null;
    } else {
      if (!room || room.id !== current.id) room = makeChat(current.id);
      room.renderFeed(current, next.active.messages);
    }
    if (dialog.open) dialogState?.refresh?.();
  }

  return {
    start() {
      if (running) return;
      running = true;
      if (!page.firstChild) page.append(minor('正在连接真人讨论…'));
      client.start();
    },
    stop() {
      if (!running) return;
      running = false;
      client.stop();
      clearTimeout(noticeTimer);
      notice.hidden = true;
      if (dialog.open) dialog.close();
      clearDialog();
    }
  };
}
