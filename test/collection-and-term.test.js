import test from 'node:test';
import assert from 'node:assert/strict';
import { collectionOf, drawOutfit, reviewReward, changeOutfit } from '../public/outfit-progress.js';
import { parseWeeks, studyWeek, meetsWeek, classify, calendarMonday } from '../public/schedule-time.js';
import { encodeState } from '../public/learning-encode.js';
import { decodeState } from '../public/learning-decode.js';
import { normalizeState } from '../src/learning.js';
const seed = { nickname:'安', unlockedOutfits:['none'],outfit:'none',termMonday:'2026-09-07' };
const now = '2026-09-08T10:20:00.000Z';
const course = {id:'first',name:'高等数学',teacher:'叶老师',weekday:1,startTime:'08:00',duration:100,weeks:[1,3,5],location:'A301',color:'green',createdAt:now};
const roundtrip = profile=>decodeState(encodeState({profile,plans:[],chats:[],courses:[course],materials:[],goals:[]}));

test('开完 50 个盲盒没有重复，每次保存后恢复图鉴、穿着、课表与周次',()=>{
  let profile={...seed};
  const prizes = new Set();
  for(let i=0;i<50;i++){
    if(i){
      const reward=reviewReward(profile,{completed:false},now);
      assert.ok(reward.award);
      profile=reward.profile;
    }
    const next=drawOutfit(profile,()=>0.42);
    assert.ok(!prizes.has(next.prize.id));
    prizes.add(next.prize.id);
    const state=roundtrip(changeOutfit(next.profile,next.prize.id));
    profile=state.profile;
    assert.equal(profile.outfit,next.prize.id);
    assert.equal(profile.termMonday,seed.termMonday);
    assert.equal(state.courses[0].location,'A301');
    assert.deepEqual(state.courses[0].weeks,[1,3,5]);
    assert.equal(collectionOf(profile).available,0);
  }
  assert.equal(prizes.size,50);
  assert.throws(()=>drawOutfit(profile));
  assert.equal(reviewReward(profile,{completed:false},now).award,false);
});

test('未拆盲盒在刷新后保留，取消、再完成不重复发放，原有装扮仍可穿',()=>{
  const profile={...seed,unlockedOutfits:['none','hat','flower','glasses','bow']};
  const a=reviewReward(profile,{completed:false},now);
  const b=reviewReward(roundtrip(a.profile).profile,a.plan,now);
  const c=reviewReward(b.profile,b.plan,now);
  assert.equal(collectionOf(c.profile).available,2);
  assert.equal(c.award,false);
  assert.equal(changeOutfit(c.profile,'hat').outfit,'hat');
  assert.throws(()=>changeOutfit(c.profile,'missing'));
  assert.equal(collectionOf(c.profile).unlocked.length,4);
});

const groupPlan = id => ({
  id, question: '汇总讨论要点', dueDate: '2026-09-10', completed: false, rewardClaimed: false,
});
const save = (profile, plans, previous) => normalizeState(encodeState({
  profile, plans, goals: [], courses: [], materials: [], chats: [],
}, previous));

test('同一小组分工删除后再加入、刷新、撤销和重做都不能再领盒子', () => {
  const plan = groupPlan('grp-original-me');
  const earned = reviewReward({ ...seed, boxCredits: 0 }, plan, now);
  assert.equal(earned.award, true);
  const opened = drawOutfit(earned.profile, () => 0);
  const saved = save(opened.profile, [earned.plan]);
  const afterDelete = decodeState(save(decodeState(saved).profile, [], saved));
  const repeated = reviewReward(afterDelete.profile, plan, now);
  assert.equal(repeated.award, false);
  assert.equal(repeated.plan.rewardClaimed, true);
  assert.equal(repeated.profile.boxCredits, 0);
  const undone = reviewReward(repeated.profile, repeated.plan, now);
  assert.equal(reviewReward(undone.profile, undone.plan, now).award, false);
  assert.equal(reviewReward(repeated.profile, groupPlan('grp-next-me'), now).award, true);
});

test('旧档从已完成和已领取记录恢复去重，首次赠盒只发一次', () => {
  const done = groupPlan('grp-legacy-me');
  const undone = groupPlan('grp-legacy-undone-me');
  const old = save(seed, [done, undone]);
  old.progress = old.progress.filter(item => item.id === 'trace-profile');
  old.progress[0].note = '{"nickname":"安"}';
  old.tasks[0].status = 'done';
  old.tasks[0].detail = '{}';
  old.tasks[1].detail = '{"rewardClaimed":true}';
  const migrated = decodeState(old);
  assert.equal(migrated.profile.boxCredits, 1);
  assert.ok(migrated.plans.every(item => item.rewardClaimed));
  const profile = decodeState(save(drawOutfit(migrated.profile).profile, [], old)).profile;
  assert.equal(profile.boxCredits, 0);
  assert.equal(reviewReward(profile, done, now).award, false);
  assert.equal(reviewReward(profile, undone, now).award, false);
});

test('50 个最长分工编号可通过服务端校验，不覆盖原有学习进度', () => {
  let profile = { ...seed, boxCredits: 0 };
  const ids = Array.from({ length: 50 }, (_, i) => 'grp-' + String(i).padStart(64, '0') + '-me');
  for (const id of ids) profile = reviewReward(profile, groupPlan(id), now).profile;
  const prior = { progress: [{ id: 'daily', date: '2026-09-08', note: '保留' }] };
  const first = save(profile, [], prior);
  const second = save(decodeState(first).profile, [], first);
  assert.equal(second.progress.length, first.progress.length);
  assert.equal(second.progress.find(p => p.id === 'daily').note, '保留');
  assert.deepEqual(decodeState(second).profile.claimedGroupIds, ids);
});

test('按自然周计算开学周、单双周和时间冲突',()=>{
  assert.equal(calendarMonday(new Date(2026,8,13)),'2026-09-07');
  assert.equal(studyWeek(seed.termMonday,new Date(2026,8,14)),2);
  assert.equal(studyWeek('',new Date()),null);
  assert.deepEqual(parseWeeks('1-6单，8、10'),[1,3,5,8,10]);
  assert.equal(parseWeeks('1-55'),null);
  assert.equal(meetsWeek(course,2),false);
  assert.equal(meetsWeek(course,3),true);
  assert.equal(classify(course,[course]),'duplicate');
  assert.equal(classify({...course,name:'概率论',weeks:[2,4]},[course]),'ready');
  assert.equal(classify({...course,name:'概率论',weeks:[3]},[course]),'conflict');
});
