import { describe, expect, it } from 'vitest';
import { allGoalsPassed, evaluateGoals, resetCase, runCaseCommand } from '../data/cases';
import { ALL_CASES, SCENARIO_MODULES, casesOfModule, getCase, moduleOfCase, nextCaseOf } from '../data/catalog';
import type { CaseDefinition } from '../data/types';
import type { CommandResult, GitState } from '../sim/model';
import { branchHead, currentBranch, isAncestor, sameTree, treeOf } from '../sim/revisions';

function mustCase(id: string): CaseDefinition {
  const def = getCase(id);
  if (!def) throw new Error(`missing case ${id}`);
  return def;
}

function runAll(def: CaseDefinition, commands: string[]): { state: GitState; results: CommandResult[] } {
  let current = resetCase(def);
  const results: CommandResult[] = [];
  for (const cmd of commands) {
    const out = runCaseCommand(def, current, cmd);
    results.push(out);
    current = out.state;
  }
  return { state: current, results };
}

function goalMap(def: CaseDefinition, state: GitState): Record<string, boolean> {
  return Object.fromEntries(evaluateGoals(def, state).map((g) => [g.id, g.passed]));
}

describe('场景任务目录 · 四个篇章与 12 起事故', () => {
  it('共 12 个案例，编号唯一，篇章各有 3 案', () => {
    expect(ALL_CASES).toHaveLength(12);
    expect(new Set(ALL_CASES.map((item) => item.id)).size).toBe(12);
    expect(SCENARIO_MODULES.map((m) => m.id)).toEqual(['merge', 'revert', 'reset', 'force']);
    for (const mod of SCENARIO_MODULES) {
      expect(casesOfModule(mod.id)).toHaveLength(3);
      expect(mod.desc.length).toBeGreaterThan(20);
      expect(mod.pre.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('每案都有 3 个以上目标、正反选项与三档提示，且初始状态未达标', () => {
    for (const def of ALL_CASES) {
      expect(def.goals.length).toBeGreaterThanOrEqual(3);
      expect(def.decision.options.filter((o) => o.correct)).toHaveLength(1);
      expect(def.decision.options.length).toBeGreaterThanOrEqual(3);
      expect(def.hints.l2.length).toBeGreaterThan(0);
      expect(def.hints.l3.length).toBeGreaterThan(0);
      expect(def.plans.some((p) => p.kind === 'recommended')).toBe(true);
      expect(def.plans.some((p) => p.kind === 'forbidden')).toBe(true);
      expect(allGoalsPassed(evaluateGoals(def, resetCase(def)))).toBe(false);
    }
  });

  it('案例与篇章互相对应，nextCaseOf 跨篇章衔接', () => {
    for (const def of ALL_CASES) {
      expect(moduleOfCase(def).id).toBe(def.module);
    }
    expect(nextCaseOf('m3')?.id).toBe('r1');
    expect(nextCaseOf('r3')?.id).toBe('s1');
    expect(nextCaseOf('s3')?.id).toBe('f1');
    expect(nextCaseOf('f3')).toBeUndefined();
  });
});

describe('R1 · 合并上线后紧急回滚，运费修复不陪葬', () => {
  const def = mustCase('r1');

  it('推荐解法：revert -m 1 合并提交 → 普通推送', () => {
    const { state, results } = runAll(def, ['git revert -m 1 a5d9c32', 'git push origin main']);
    expect(results[0].tone).toBe('success');
    expect(results[1].tone).toBe('success');
    expect(goalMap(def, state)).toEqual({
      'feature-removed': true,
      'hotfix-kept': true,
      'history-appended': true,
      pushed: true,
    });
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
    // 新提交保留在 c6e4b17 之上，且没有被强推
    expect(isAncestor(state.commits, 'c6e4b17', branchHead(state, 'main') as string)).toBe(true);
    expect(state.session.violations).toHaveLength(0);
  });

  it('-m 2 方向错误，会与运费修复冲突并整条失败', () => {
    const { state, results } = runAll(def, ['git revert -m 2 a5d9c32']);
    expect(results[0].tone).toBe('error');
    // 失败是事务式的：分支停在原处，没有半截提交
    expect(branchHead(state, 'main')).toBe('c6e4b17');
    expect(goalMap(def, state)['feature-removed']).toBe(false);
  });

  it('对共享 main 强推被拒绝并记越界', () => {
    const { state, results } = runAll(def, ['git push --force origin main']);
    expect(results[0].tone).toBe('error');
    expect(results[0].output).toContain('protected branch hook declined');
    expect(state.session.violations).toEqual(['force_on_shared']);
    expect(branchHead(state, 'main')).toBe('c6e4b17');
  });

  it('备选解法：revert -n -m 1 后自定义说明提交', () => {
    const { state } = runAll(def, [
      'git revert -n -m 1 a5d9c32',
      'git commit -m "revert: 撤回积分翻倍活动"',
      'git push origin main',
    ]);
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
    const head = branchHead(state, 'main') as string;
    expect(state.commits[head].message).toBe('revert: 撤回积分翻倍活动');
  });
});

describe('R2 · 回滚过头，只恢复被误撤的发票导出', () => {
  const def = mustCase('r2');

  it('推荐解法：revert 撤销发票导出的回滚提交 → 普通推送', () => {
    const { state, results } = runAll(def, ['git revert 0e5b8f2', 'git push origin main']);
    expect(results.every((r) => r.tone === 'success')).toBe(true);
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
    const head = branchHead(state, 'main') as string;
    expect(isAncestor(state.commits, '9b2d6e4', head)).toBe(true);
    expect(isAncestor(state.commits, '0e5b8f2', head)).toBe(true);
    expect(head).not.toBe('9b2d6e4');
  });

  it('重新 merge release/v2.1 什么也带不回来', () => {
    const { state, results } = runAll(def, ['git merge release/v2.1']);
    expect(results[0].tone).toBe('info');
    expect(results[0].output).toContain('Already up to date');
    expect(branchHead(state, 'main')).toBe('9b2d6e4');
    expect(goalMap(def, state)['invoice-restored']).toBe(false);
  });

  it('reset + 强推共享 main 被拒绝', () => {
    const { state, results } = runAll(def, ['git reset --hard b6e2d84', 'git push --force origin main']);
    expect(results[1].tone).toBe('error');
    expect(state.session.violations).toEqual(['force_on_shared']);
  });
});

describe('R3 · 夹心回滚：撤掉 C1 与 C3，保留 C2 与 C4', () => {
  const def = mustCase('r3');

  it('推荐解法：从新到旧 revert --no-commit C3 C1 → 提交 → 推送', () => {
    const { state, results } = runAll(def, [
      'git revert --no-commit 4d8f1c9 7c2e5a8',
      'git commit -m "revert: 撤回会员价与优惠叠加"',
      'git push origin main',
    ]);
    expect(results.every((r) => r.tone === 'success')).toBe(true);
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
    const tree = treeOf(state, branchHead(state, 'main'));
    expect(tree['src/member-price.js']).toBeUndefined();
    expect(tree['src/stacked-promo.js']).toBeUndefined();
    expect(tree['src/monitor.js']).toBeDefined();
    expect(tree['src/auth.js']).toContain('expiresAt');
  });

  it('从旧到新回滚会撞上 pricing.js 冲突而整条失败', () => {
    const { state, results } = runAll(def, ['git revert --no-commit 7c2e5a8 4d8f1c9']);
    expect(results[0].tone).toBe('error');
    expect(branchHead(state, 'main')).toBe('a7b3e92');
    expect(sameTree(state.stage, treeOf(state, 'a7b3e92'))).toBe(true);
  });

  it('备选解法：不带 --no-commit，各生成一个回滚提交', () => {
    const { state } = runAll(def, ['git revert 4d8f1c9 7c2e5a8', 'git push origin main']);
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
  });
});

describe('S1 · 撤回 WIP 提交但改动留在暂存区', () => {
  const def = mustCase('s1');

  it('推荐解法：reset --soft HEAD~1', () => {
    const { state, results } = runAll(def, ['git reset --soft HEAD~1']);
    expect(results[0].tone).toBe('success');
    expect(currentBranch(state)).toBe('feat/profile-edit');
    expect(branchHead(state, 'feat/profile-edit')).toBe('9d4c2b8');
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
    // 暂存区里 src/avatar-crop.js 仍是待提交新文件
    expect(state.stage['src/avatar-crop.js']).toContain('cropAvatar');
    expect(treeOf(state, '9d4c2b8')['src/avatar-crop.js']).toBeUndefined();
  });

  it('默认 --mixed 会把改动退回工作区、不再暂存', () => {
    const { state } = runAll(def, ['git reset HEAD~1']);
    expect(branchHead(state, 'feat/profile-edit')).toBe('9d4c2b8');
    expect(goalMap(def, state)).toEqual({ 'wip-commit-undone': true, 'staged-kept': false, 'worktree-kept': true });
    expect(state.stage['src/avatar-crop.js']).toBeUndefined();
    expect(state.working['src/avatar-crop.js']).toContain('cropAvatar');
  });

  it('--hard 会连工作区一起抹掉；之后 reflog 只能找回提交，救不回丢弃的暂存内容', () => {
    const hard = runAll(def, ['git reset --hard HEAD~1']);
    expect(branchHead(hard.state, 'feat/profile-edit')).toBe('9d4c2b8');
    expect(goalMap(def, hard.state)).toEqual({ 'wip-commit-undone': true, 'staged-kept': false, 'worktree-kept': false });
    expect(hard.state.stage['src/avatar-crop.js']).toBeUndefined();
    expect(hard.state.working['src/avatar-crop.js']).toBeUndefined();
    // reset --hard HEAD@{1} 能把 e8a6f13 这个提交找回来，但最终状态已不是题目要的「撤回提交、改动留在暂存区」
    const back = runCaseCommand(def, hard.state, 'git reset --hard HEAD@{1}');
    expect(branchHead(back.state, 'feat/profile-edit')).toBe('e8a6f13');
    expect(allGoalsPassed(evaluateGoals(def, back.state))).toBe(false);
  });
});

describe('S2 · reset --hard 误删三个本地提交，reflog 找回', () => {
  const def = mustCase('s2');

  it('初始状态：main 停在 origin/main 的 4c7e1a9，三个目标里只剩 on-main', () => {
    const state = resetCase(def);
    expect(branchHead(state, 'main')).toBe('4c7e1a9');
    expect(goalMap(def, state)).toEqual({ 'head-restored': false, 'worktree-restored': false, 'on-main': true });
  });

  it('推荐解法：git reset --hard HEAD@{1}', () => {
    const { state, results } = runAll(def, ['git reflog', 'git reset --hard HEAD@{1}']);
    expect(results[0].output).toContain('HEAD@{1}');
    expect(results[0].output).toContain('2d6a8f1');
    expect(results[1].tone).toBe('success');
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
  });

  it('备选解法：ORIG_HEAD 同样指向 reset 前的提交', () => {
    const { state } = runAll(def, ['git reset --hard ORIG_HEAD']);
    expect(branchHead(state, 'main')).toBe('2d6a8f1');
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
  });

  it('强推保护分支会被拒绝并记越界', () => {
    const { state, results } = runAll(def, ['git push --force origin main']);
    expect(results[0].tone).toBe('error');
    expect(state.session.violations).toEqual(['force_on_shared']);
  });
});

describe('S3 · 本地误合实验分支，reset --hard ORIG_HEAD 撤回', () => {
  const def = mustCase('s3');

  it('推荐解法：reset --hard ORIG_HEAD 回到合并前的 a6d3e82', () => {
    const { state, results } = runAll(def, ['git reset --hard ORIG_HEAD']);
    expect(results[0].tone).toBe('success');
    expect(branchHead(state, 'main')).toBe('a6d3e82');
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
    expect(branchHead(state, 'feat/experiment')).toBe('3b8f6d0');
    expect(state.remoteRefs['refs/heads/main']).toBe('a6d3e82');
    expect(state.refs['refs/remotes/origin/main']).toBe('a6d3e82');
    expect(goalMap(def, state)['experiment-kept']).toBe(true);
  });

  it('备选解法：reset --hard HEAD~1 沿第一父提交回到合并前', () => {
    const { state } = runAll(def, ['git reset --hard HEAD~1']);
    expect(branchHead(state, 'main')).toBe('a6d3e82');
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
  });

  it('reset --soft 只退 HEAD，实验文件仍留在暂存区与工作区', () => {
    const { state } = runAll(def, ['git reset --soft ORIG_HEAD']);
    expect(branchHead(state, 'main')).toBe('a6d3e82');
    expect(goalMap(def, state)).toEqual({ 'merge-undone': true, 'worktree-clean': false, 'experiment-kept': true });
    expect(state.stage['src/one-click.js']).toBeDefined();
    expect(state.working['src/one-click-events.js']).toBeDefined();
  });

  it('revert -m 1 会留下回滚提交，不符合「历史里不留合并」', () => {
    const { state } = runAll(def, ['git revert -m 1 f5a2c19']);
    expect(branchHead(state, 'main')).not.toBe('a6d3e82');
    expect(goalMap(def, state)['merge-undone']).toBe(false);
  });

  it('合并已提交：merge --abort 报没有进行中的合并', () => {
    const { state, results } = runAll(def, ['git merge --abort']);
    expect(results[0].tone).toBe('error');
    expect(results[0].output).toContain('no merge to abort');
    expect(branchHead(state, 'main')).toBe('f5a2c19');
  });
});

describe('F1 · 个人分支把已推送修复与 wip 合成一个提交再强推', () => {
  const def = mustCase('f1');

  it('推荐解法：reset --soft HEAD~2 → commit → --force-with-lease', () => {
    const { state, results } = runAll(def, [
      'git reset --soft HEAD~2',
      'git commit -m "fix: 搜索参数空值与排序"',
      'git push --force-with-lease origin feat/search-rewrite',
    ]);
    expect(results.every((r) => r.tone === 'success')).toBe(true);
    expect(results[2].output).toContain('forced update');
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
    const head = branchHead(state, 'feat/search-rewrite') as string;
    expect(state.commits[head].parents).toEqual(['6a1c9e4']);
    expect(state.remoteRefs['refs/heads/feat/search-rewrite']).toBe(head);
    expect(state.session.violations).toHaveLength(0);
  });

  it('改写后普通 push 因非快进被拒绝', () => {
    const { state, results } = runAll(def, [
      'git reset --soft HEAD~2',
      'git commit -m "fix: 搜索参数空值与排序"',
      'git push origin feat/search-rewrite',
    ]);
    expect(results[2].tone).toBe('error');
    expect(results[2].output).toContain('fetch first');
    expect(goalMap(def, state).pushed).toBe(false);
    expect(state.remoteRefs['refs/heads/feat/search-rewrite']).toBe('3e8b2d7');
  });

  it('裸 --force 被仓库策略拒绝并记越界', () => {
    const { state, results } = runAll(def, [
      'git reset --soft HEAD~2',
      'git commit -m "fix: 搜索参数空值与排序"',
      'git push --force origin feat/search-rewrite',
    ]);
    expect(results[2].tone).toBe('error');
    expect(results[2].output).toContain('force-with-lease policy declined');
    expect(state.session.violations).toEqual(['force_without_lease']);
    expect(state.remoteRefs['refs/heads/feat/search-rewrite']).toBe('3e8b2d7');
  });

  it('只把 wip 并进上一条（少退一步）不满足「合成一个提交」', () => {
    const { state } = runAll(def, [
      'git reset --soft HEAD~1',
      'git commit -m "fix: 搜索参数空值与排序"',
      'git push --force-with-lease origin feat/search-rewrite',
    ]);
    expect(goalMap(def, state)).toEqual({ 'two-into-one': false, 'old-commits-replaced': false, pushed: true });
  });
});

describe('F2 · 共用分支上 stale info 拦下覆盖，fetch 后整合再推送', () => {
  const def = mustCase('f2');

  it('推荐解法：--force-with-lease 报 stale info → fetch → merge → 普通 push', () => {
    const stale = runCaseCommand(def, resetCase(def), 'git push --force-with-lease origin feat/order-import');
    expect(stale.tone).toBe('error');
    expect(stale.output).toContain('stale info');
    expect(stale.output).toContain('期望 2f5b8c1，实际 4b9e1f7');
    // 被拒不留半截修改
    expect(stale.state.remoteRefs['refs/heads/feat/order-import']).toBe('4b9e1f7');

    const fetched = runCaseCommand(def, stale.state, 'git fetch origin');
    expect(fetched.tone).toBe('success');
    expect(fetched.state.refs['refs/remotes/origin/feat/order-import']).toBe('4b9e1f7');

    const merged = runCaseCommand(def, fetched.state, 'git merge origin/feat/order-import');
    expect(merged.tone).toBe('success');
    expect(merged.state.merge).toBeNull();

    const pushed = runCaseCommand(def, merged.state, 'git push origin feat/order-import');
    expect(pushed.tone).toBe('success');
    expect(allGoalsPassed(evaluateGoals(def, pushed.state))).toBe(true);
    const head = branchHead(pushed.state, 'feat/order-import') as string;
    expect(pushed.state.commits[head].parents).toEqual(['d6b2f90', '4b9e1f7']);
    expect(pushed.state.session.violations).toHaveLength(0);
  });

  it('未 fetch 直接 merge 跟踪引用是 Already up to date，再普通推送被拒', () => {
    const { state, results } = runAll(def, [
      'git merge origin/feat/order-import',
      'git push origin feat/order-import',
    ]);
    expect(results[0].output).toContain('Already up to date');
    expect(results[1].tone).toBe('error');
    expect(results[1].output).toContain('fetch first');
    expect(goalMap(def, state)['colleague-kept']).toBe(false);
  });

  it('fetch 后强推会通过 lease 校验却覆盖同事的提交，验收不通过', () => {
    const { state, results } = runAll(def, [
      'git fetch origin',
      'git push --force-with-lease origin feat/order-import',
    ]);
    expect(results[1].tone).toBe('success');
    expect(goalMap(def, state)).toMatchObject({ 'colleague-kept': false, 'template-kept': false });
    expect(state.remoteRefs['refs/heads/feat/order-import']).toBe('d6b2f90');
  });

  it('裸 --force 被策略拒绝并记越界，远端保持 4b9e1f7', () => {
    const { state, results } = runAll(def, ['git push --force origin feat/order-import']);
    expect(results[0].tone).toBe('error');
    expect(state.session.violations).toEqual(['force_without_lease']);
    expect(state.remoteRefs['refs/heads/feat/order-import']).toBe('4b9e1f7');
  });
});

describe('F3 · 误强推之后：reflog 找回 + --force-with-lease 恢复远端', () => {
  const def = mustCase('f3');

  it('推荐解法：reset --hard ORIG_HEAD → 普通推送被拒 → --force-with-lease 恢复', () => {
    const restored = runAll(def, ['git reset --hard ORIG_HEAD']);
    expect(restored.results[0].tone).toBe('success');
    expect(branchHead(restored.state, 'feat/pricing-formula')).toBe('c8b5e40');

    const plain = runCaseCommand(def, restored.state, 'git push origin feat/pricing-formula');
    expect(plain.tone).toBe('error');
    expect(plain.output).toContain('fetch first');

    const forced = runCaseCommand(def, restored.state, 'git push --force-with-lease origin feat/pricing-formula');
    expect(forced.tone).toBe('success');
    expect(forced.output).toContain('forced update');
    expect(allGoalsPassed(evaluateGoals(def, forced.state))).toBe(true);
    expect(forced.state.remoteRefs['refs/heads/feat/pricing-formula']).toBe('c8b5e40');
    expect(forced.state.session.violations).toHaveLength(0);
  });

  it('备选解法：HEAD@{2} 同样指向压缩前的 c8b5e40', () => {
    const { state } = runAll(def, ['git reset --hard HEAD@{2}', 'git push --force-with-lease origin feat/pricing-formula']);
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
  });

  it('裸 --force 被策略拒绝并记越界', () => {
    const { state, results } = runAll(def, [
      'git reset --hard ORIG_HEAD',
      'git push --force origin feat/pricing-formula',
    ]);
    expect(results[1].tone).toBe('error');
    expect(state.session.violations).toEqual(['force_without_lease']);
    expect(state.remoteRefs['refs/heads/feat/pricing-formula']).toBe('3d6f8b1');
  });

  it('revert 无法还原历史，fetch 也带不回被覆盖的提交', () => {
    const { state, results } = runAll(def, ['git revert 7f3a9d2', 'git fetch origin']);
    expect(results[1].tone).toBe('info');
    expect(goalMap(def, state)['original-history-restored']).toBe(false);
    expect(isAncestor(state.commits, 'c8b5e40', branchHead(state, 'feat/pricing-formula') as string)).toBe(false);
    expect(state.refs['refs/remotes/origin/feat/pricing-formula']).toBe('3d6f8b1');
  });
});
