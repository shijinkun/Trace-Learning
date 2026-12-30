import { OUTFITS, outfitById } from './outfit-catalog.js';

const isGroupPlan = id => typeof id === 'string' && /^grp-[A-Za-z0-9_-]{1,64}-me$/.test(id);

// 同一份小组分工可被删除后再次加入，领奖记录不能只挂在当前计划上。
// 旧档中已撤销的计划仍可能有 rewardClaimed，较早的已完成计划则可能缺少该字段。
export function groupRewardIds(profile, plans) {
  const stored = profile?.claimedGroupIds;
  const ids = new Set(Array.isArray(stored) ? stored.filter(isGroupPlan) : []);
  if (Array.isArray(plans)) {
    for (const plan of plans) {
      if (isGroupPlan(plan?.id) && (plan.completed || plan.rewardClaimed)) ids.add(plan.id);
    }
  }
  return [...ids];
}

export function collectionOf(profile) {
  const unlocked = [...new Set((profile.unlockedOutfits || []).filter(id => outfitById(id)))];
  // 首次进入盲盒衣橱赠送一次，新旧学习档案一致。0 表示确实已经用完。
  const credits = Number.isInteger(profile.boxCredits) ? profile.boxCredits : 1;
  return {
    unlocked,
    available: Math.min(OUTFITS.length - unlocked.length, Math.max(0, credits)),
    equipped: unlocked.includes(profile.outfit) ? profile.outfit : 'none'
  };
}

export function drawOutfit(profile, random = Math.random) {
  const { available, unlocked } = collectionOf(profile);
  if (!available) throw new Error('没有剩余盲盒，先完成一条新计划吧。');
  const remaining = OUTFITS.filter(item => !unlocked.includes(item.id));
  const prize = remaining[Math.floor(random() * remaining.length)];
  return {
    prize,
    profile: { ...profile, boxCredits: available - 1, unlockedOutfits: ['none', ...unlocked, prize.id] }
  };
}

export function changeOutfit(profile, id) {
  if (id !== 'none' && !collectionOf(profile).unlocked.includes(id)) throw new Error('这件装扮还未解锁。');
  return { ...profile, outfit: id };
}

export function reviewReward(profile, plan, now) {
  const { available, unlocked } = collectionOf(profile);
  const claimedGroupIds = groupRewardIds(profile, [plan]);
  const completed = !plan.completed;
  const first = completed && !plan.rewardClaimed && !claimedGroupIds.includes(plan.id);
  const award = first && available + unlocked.length < OUTFITS.length;
  if (award && isGroupPlan(plan.id)) claimedGroupIds.push(plan.id);
  return {
    // 完成或撤销后，计划均已经历过首次完成，不能再次领取。
    plan: { ...plan, completed, completedAt: completed ? now : null, rewardClaimed: true },
    profile: { ...profile, boxCredits: available + Number(award), claimedGroupIds },
    award
  };
}
