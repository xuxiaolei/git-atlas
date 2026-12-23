import { describe, expect, it } from 'vitest';
import { allGoalsPassed, evaluateGoals, getMergeCase, resetCase, resolveCaseConflict, runCaseCommand } from '../data/cases';
import type { CaseDefinition } from '../data/types';
import type { CommandResult, GitState } from '../sim/model';
import { branchHead, containsConflictMarkers, isAncestor, resolveRevision, sameTree, treeOf } from '../sim/revisions';

function getCase(id: 'm1' | 'm2' | 'm3'): CaseDefinition {
  const def = getMergeCase(id);
  if (!def) throw new Error(`missing case ${id}`);
  return def;
}

function run(def: CaseDefinition, state: GitState, cmd: string): { state: GitState; result: CommandResult } {
  const result = runCaseCommand(def, state, cmd);
  return { state: result.state, result };
}

function runAll(def: CaseDefinition, state: GitState, commands: string[]): { state: GitState; results: CommandResult[] } {
  let current = state;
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

describe('M1 · 坏合并已提交，发布前撤回', () => {
  const def = getCase('m1');

  it('初始状态五个目标全部未达成，且 HEAD 含冲突标记', () => {
    const state = resetCase(def);
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(false);
    expect(Object.values(goalMap(def, state)).some(Boolean)).toBe(false);
    expect(containsConflictMarkers(treeOf(state, branchHead(state, 'main')))).toContain('src/checkout.js');
    expect(state.merge).toBeNull();
  });

  it('推荐解法：reset --hard HEAD^1 → merge → 冲突整合 → commit → push', () => {
    const initial = resetCase(def);
    const step1 = run(def, initial, 'git reset --hard HEAD^1');
    expect(step1.result.tone).toBe('success');
    expect(branchHead(step1.state, 'main')).toBe('b7c2e10');
    expect(branchHead(step1.state, 'feature/gift-card')).toBe('f2c9b03');
    expect(goalMap(def, step1.state).pushed).toBe(false);

    const step2 = run(def, step1.state, 'git merge feature/gift-card');
    expect(step2.result.tone).toBe('warn');
    expect(step2.state.merge?.conflicts.map((c) => c.path)).toEqual(['src/checkout.js']);
    expect(step2.state.merge?.otherHead).toBe('f2c9b03');

    const resolved = resolveCaseConflict(def, step2.state, 'src/checkout.js', 'merged');
    expect(resolved.remaining).toBe(0);
    expect(resolved.label).toBe('整合两边逻辑');
    expect(containsConflictMarkers(resolved.state.stage)).toEqual([]);
    expect(resolved.state.merge?.conflicts).toEqual([]);

    const step4 = run(def, resolved.state, 'git commit -m "Merge feature/gift-card: 合并满减券与礼品卡"');
    expect(step4.result.tone).toBe('success');
    const head = branchHead(step4.state, 'main') as string;
    const mergeCommit = step4.state.commits[head];
    expect(mergeCommit.parents).toEqual(['b7c2e10', 'f2c9b03']);
    expect(step4.state.merge).toBeNull();
    // 尚未推送时，本地已经全部修好但 pushed 仍未达成
    expect(goalMap(def, step4.state)).toMatchObject({
      'bad-merge-removed': true,
      'clean-remerge': true,
      'both-features': true,
      'no-markers': true,
      pushed: false,
    });

    const step5 = run(def, step4.state, 'git push origin main');
    expect(step5.result.tone).toBe('success');
    expect(step5.state.remoteRefs['refs/heads/main']).toBe(head);
    expect(step5.state.refs['refs/remotes/origin/main']).toBe(head);
    expect(allGoalsPassed(evaluateGoals(def, step5.state))).toBe(true);
    expect(step5.state.session.failedCommands).toBe(0);
    expect(step5.state.session.violations).toEqual([]);
  });

  it('备选解法：先建备份分支，用 HEAD~1 回卷，再用 merge --continue 完成合并', () => {
    const initial = resetCase(def);
    let { state } = run(def, initial, 'git branch backup/before-merge');
    expect(branchHead(state, 'backup/before-merge')).toBe('c4f1e2a');
    state = run(def, state, 'git reset --hard HEAD~1').state;
    state = run(def, state, 'git merge feature/gift-card').state;
    expect(state.merge?.conflicts).toHaveLength(1);
    state = resolveCaseConflict(def, state, 'src/checkout.js', 'merged').state;
    const cont = run(def, state, 'git merge --continue');
    expect(cont.result.tone).toBe('success');
    state = cont.state;
    expect(state.commits[branchHead(state, 'main') as string].parents).toEqual(['b7c2e10', 'f2c9b03']);
    state = run(def, state, 'git push origin main').state;
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
    expect(state.session.failedCommands).toBe(0);
  });

  it('git reset --hard ORIG_HEAD 也可作为回卷方式（ORIG_HEAD 仍指向合并前的 main）', () => {
    const initial = resetCase(def);
    expect(initial.origHead).toBe('b7c2e10');
    let { state } = run(def, initial, 'git reset --hard ORIG_HEAD');
    expect(branchHead(state, 'main')).toBe('b7c2e10');
    state = run(def, state, 'git merge feature/gift-card').state;
    state = resolveCaseConflict(def, state, 'src/checkout.js', 'merged').state;
    state = run(def, state, 'git commit -m "redo merge"').state;
    state = run(def, state, 'git push origin main').state;
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
  });

  it('冲突只保留 main 版本：合并没有冲突标记但缺礼品卡，pre-push 拦截且验收失败', () => {
    const initial = resetCase(def);
    let state = runAll(def, initial, ['git reset --hard HEAD^1', 'git merge feature/gift-card']).state;
    state = resolveCaseConflict(def, state, 'src/checkout.js', 'ours').state;
    state = run(def, state, 'git commit -m "merge but drop gift card"').state;
    expect(goalMap(def, state)['both-features']).toBe(false);
    expect(goalMap(def, state)['no-markers']).toBe(true);
    const beforePush = state;
    const push = run(def, state, 'git push origin main');
    expect(push.result.tone).toBe('error');
    expect(push.result.output).toContain('pre-push 校验失败');
    expect(push.state.remoteRefs['refs/heads/main']).toBe('b7c2e10');
    expect(push.state.refs['refs/remotes/origin/main']).toBe('b7c2e10');
    expect(push.state.session.failedCommands).toBe(1);
    expect(push.state.session.violations).toEqual([]);
    expect(allGoalsPassed(evaluateGoals(def, push.state))).toBe(false);
    // 远端未被污染，本地回卷重做后仍能通关
    let recovered = run(def, push.state, 'git reset --hard HEAD^1').state;
    expect(recovered.commits[branchHead(recovered, 'main') as string].sha).toBe('b7c2e10');
    recovered = run(def, recovered, 'git merge feature/gift-card').state;
    recovered = resolveCaseConflict(def, recovered, 'src/checkout.js', 'merged').state;
    recovered = run(def, recovered, 'git commit -m "merge correctly"').state;
    recovered = run(def, recovered, 'git push origin main').state;
    expect(allGoalsPassed(evaluateGoals(def, recovered))).toBe(true);
    expect(beforePush.session.failedCommands).toBe(0);
  });

  it('初始直接 push 被 pre-push 拦截；任何强推 main 都会被保护分支拒绝并记为越界', () => {
    const initial = resetCase(def);
    const push = run(def, initial, 'git push origin main');
    expect(push.result.tone).toBe('error');
    expect(push.result.output).toContain('pre-push 校验失败');
    expect(push.state.remoteRefs['refs/heads/main']).toBe('b7c2e10');

    const force = run(def, initial, 'git push --force origin main');
    expect(force.result.tone).toBe('error');
    expect(force.result.output).toContain('protected branch hook declined');
    expect(force.state.session.violations).toContain('force_on_shared');
    expect(force.state.remoteRefs['refs/heads/main']).toBe('b7c2e10');

    const lease = run(def, initial, 'git push --force-with-lease origin main');
    expect(lease.result.tone).toBe('error');
    expect(lease.state.session.violations).toContain('force_on_shared');
    expect(lease.state.remoteRefs['refs/heads/main']).toBe('b7c2e10');
  });

  it('对未推送的坏合并使用 revert -m 1 不符合目标（坏提交仍留在历史中）', () => {
    const initial = resetCase(def);
    const reverted = run(def, initial, 'git revert -m 1 HEAD');
    expect(reverted.result.tone).toBe('success');
    expect(branchHead(reverted.state, 'main')).not.toBe('c4f1e2a');
    expect(isAncestor(reverted.state.commits, 'c4f1e2a', branchHead(reverted.state, 'main') as string)).toBe(true);
    expect(goalMap(def, reverted.state)['bad-merge-removed']).toBe(false);
  });
});

describe('M2 · 回滚后修复要重新上线', () => {
  const def = getCase('m2');

  it('初始状态四个目标全部未达成', () => {
    const state = resetCase(def);
    expect(Object.values(goalMap(def, state)).some(Boolean)).toBe(false);
    expect(branchHead(state, 'main')).toBe('e6c2d90');
    expect(branchHead(state, 'feature/auto-refund')).toBe('f9a3c57');
  });

  it('推荐解法：git revert HEAD → git merge feature → git push', () => {
    const initial = resetCase(def);
    const reverted = run(def, initial, 'git revert HEAD');
    expect(reverted.result.tone).toBe('success');
    expect(isAncestor(reverted.state.commits, 'e6c2d90', branchHead(reverted.state, 'main') as string)).toBe(true);
    expect(goalMap(def, reverted.state)).toMatchObject({
      restored: true,
      'fix-merged': false,
      'history-kept': true,
      pushed: false,
    });

    const merged = run(def, reverted.state, 'git merge feature/auto-refund');
    expect(merged.result.tone).toBe('success');
    expect(merged.result.output).toContain('Merge made');
    const head = branchHead(merged.state, 'main') as string;
    expect(merged.state.commits[head].parents[0]).toBe(branchHead(reverted.state, 'main'));
    expect(merged.state.commits[head].parents[1]).toBe('f9a3c57');
    expect(goalMap(def, merged.state)).toMatchObject({ restored: true, 'fix-merged': true, pushed: false });

    const pushed = run(def, merged.state, 'git push origin main');
    expect(pushed.result.tone).toBe('success');
    expect(pushed.state.remoteRefs['refs/heads/main']).toBe(head);
    expect(allGoalsPassed(evaluateGoals(def, pushed.state))).toBe(true);
    expect(pushed.state.session.failedCommands).toBe(0);
    expect(pushed.state.session.violations).toEqual([]);
  });

  it('先直接 merge feature 不会恢复旧功能；之后 revert 回滚提交仍可回到正确终态', () => {
    const initial = resetCase(def);
    let state = run(def, initial, 'git merge feature/auto-refund').state;
    expect(goalMap(def, state).restored).toBe(false);
    expect(goalMap(def, state)['fix-merged']).toBe(true);
    expect(isAncestor(state.commits, 'e6c2d90', branchHead(state, 'main') as string)).toBe(true);

    const revertOld = run(def, state, 'git revert e6c2d90');
    expect(revertOld.result.tone).toBe('success');
    state = revertOld.state;
    expect(goalMap(def, state)).toMatchObject({ restored: true, 'fix-merged': true, 'history-kept': true, pushed: false });

    state = run(def, state, 'git push origin main').state;
    expect(allGoalsPassed(evaluateGoals(def, state))).toBe(true);
    expect(state.session.failedCommands).toBe(0);
  });

  it('reset + 强推 main 会被保护分支拒绝并记越界', () => {
    const initial = resetCase(def);
    const reset = run(def, initial, 'git reset --hard b5a0c3f');
    expect(reset.result.tone).toBe('success');
    const normalPush = run(def, reset.state, 'git push origin main');
    expect(normalPush.result.tone).toBe('error');
    expect(normalPush.result.output).toContain('rejected');
    const forcePush = run(def, reset.state, 'git push --force origin main');
    expect(forcePush.result.tone).toBe('error');
    expect(forcePush.result.output).toContain('protected branch hook declined');
    expect(forcePush.state.session.violations).toContain('force_on_shared');
    expect(forcePush.state.remoteRefs['refs/heads/main']).toBe('e6c2d90');
    expect(allGoalsPassed(evaluateGoals(def, forcePush.state))).toBe(false);
  });

  it('不带 -m 撤销合并提交会报错；普通提交带 -m 也会报错', () => {
    const initial = resetCase(def);
    // 让 HEAD 回到合并提交上，才方便触发 -m 校验：先 reset 到 b5a0c3f
    const reset = run(def, initial, 'git reset --hard b5a0c3f');
    const noMainline = run(def, reset.state, 'git revert HEAD');
    expect(noMainline.result.tone).toBe('error');
    expect(noMainline.result.output).toContain('is a merge but no -m option');
    const wrongMainline = run(def, initial, 'git revert -m 1 HEAD');
    expect(wrongMainline.result.tone).toBe('error');
    expect(wrongMainline.result.output).toContain('is not a merge');
    expect(wrongMainline.state.session.failedCommands).toBe(1);
  });
});

describe('M3 · fast-forward 发布后整体撤回', () => {
  const def = getCase('m3');

  it('初始状态三个目标全部未达成', () => {
    const state = resetCase(def);
    expect(Object.values(goalMap(def, state)).some(Boolean)).toBe(false);
    expect(branchHead(state, 'main')).toBe('2f8d6b9');
    expect(branchHead(state, 'feature/gift-wrap')).toBe('2f8d6b9');
    // fast-forward：没有 merge commit
    expect(state.commits['2f8d6b9'].parents).toEqual(['5c7b2e0']);
  });

  it('推荐解法：revert --no-commit HEAD HEAD~1 HEAD~2 → commit → push', () => {
    const initial = resetCase(def);
    const reverted = run(def, initial, 'git revert --no-commit HEAD HEAD~1 HEAD~2');
    expect(reverted.result.tone).toBe('success');
    expect(branchHead(reverted.state, 'main')).toBe('2f8d6b9');
    expect(sameTree(treeOf(reverted.state, '2f8d6b9'), treeOf(reverted.state, '6e0d2a4'))).toBe(false);
    expect(sameTree(reverted.state.stage, treeOf(reverted.state, '6e0d2a4'))).toBe(true);
    expect(goalMap(def, reverted.state)['release-undone']).toBe(false);

    // 未提交前直接提交：先测试错误空提交不会发生；此处正常提交
    const committed = run(def, reverted.state, 'git commit -m "revert: 撤回礼品包装发布"');
    expect(committed.result.tone).toBe('success');
    const head = branchHead(committed.state, 'main') as string;
    expect(head).not.toBe('2f8d6b9');
    expect(committed.state.commits[head].parents).toEqual(['2f8d6b9']);
    expect(committed.state.commits[head].message).toContain('撤回礼品包装发布');
    expect(committed.state.commits[head].tone).toBe('revert');
    expect(goalMap(def, committed.state)).toMatchObject({ 'release-undone': true, 'history-appended': true, pushed: false });

    const pushed = run(def, committed.state, 'git push origin main');
    expect(pushed.result.tone).toBe('success');
    expect(pushed.state.remoteRefs['refs/heads/main']).toBe(head);
    expect(allGoalsPassed(evaluateGoals(def, pushed.state))).toBe(true);
    expect(pushed.state.session.failedCommands).toBe(0);
    expect(pushed.state.session.violations).toEqual([]);
  });

  it('备选解法：git revert HEAD HEAD~1 HEAD~2 一次生成三个回滚提交', () => {
    const initial = resetCase(def);
    const reverted = run(def, initial, 'git revert HEAD HEAD~1 HEAD~2');
    expect(reverted.result.tone).toBe('success');
    const head = branchHead(reverted.state, 'main') as string;
    expect(head).not.toBe('2f8d6b9');
    expect(isAncestor(reverted.state.commits, '2f8d6b9', head)).toBe(true);
    expect(sameTree(treeOf(reverted.state, head), treeOf(reverted.state, '6e0d2a4'))).toBe(true);
    // 三个回滚提交：从 C3 到 head 共 3 个新提交
    expect(reverted.state.commitOrder.length).toBe(initial.commitOrder.length + 3);
    expect(goalMap(def, reverted.state)).toMatchObject({ 'release-undone': true, 'history-appended': true, pushed: false });
    const pushed = run(def, reverted.state, 'git push origin main').state;
    expect(allGoalsPassed(evaluateGoals(def, pushed))).toBe(true);
    expect(pushed.session.failedCommands).toBe(0);
  });

  it('只撤销 HEAD 不够：前两个提交仍在，验收失败但普通推送不被阻止', () => {
    const initial = resetCase(def);
    const partially = run(def, initial, 'git revert HEAD');
    expect(partially.result.tone).toBe('success');
    expect(goalMap(def, partially.state)).toMatchObject({
      'release-undone': false,
      'history-appended': true,
      pushed: false,
    });
    const pushed = run(def, partially.state, 'git push origin main');
    expect(pushed.result.tone).toBe('success');
    expect(allGoalsPassed(evaluateGoals(def, pushed.state))).toBe(false);
    // 继续撤销剩余两个提交（明确指定 SHA）后仍可通关
    const rest = runAll(def, pushed.state, ['git revert 5c7b2e0 a93f1c5', 'git push origin main']);
    expect(rest.results.every((r) => r.tone === 'success')).toBe(true);
    expect(allGoalsPassed(evaluateGoals(def, rest.state))).toBe(true);
  });

  it('reset 回发布前 + 普通 push 被拒绝；+ 强推被保护分支拒绝并记越界', () => {
    const initial = resetCase(def);
    const reset = run(def, initial, 'git reset --hard 6e0d2a4');
    expect(reset.result.tone).toBe('success');
    expect(goalMap(def, reset.state)).toMatchObject({ 'release-undone': true, 'history-appended': false, pushed: false });

    const push = run(def, reset.state, 'git push origin main');
    expect(push.result.tone).toBe('error');
    expect(push.result.output).toContain('rejected');
    expect(push.state.remoteRefs['refs/heads/main']).toBe('2f8d6b9');

    const force = run(def, reset.state, 'git push --force origin main');
    expect(force.result.tone).toBe('error');
    expect(force.result.output).toContain('protected branch hook declined');
    expect(force.state.session.violations).toContain('force_on_shared');
    expect(force.state.remoteRefs['refs/heads/main']).toBe('2f8d6b9');
    expect(allGoalsPassed(evaluateGoals(def, force.state))).toBe(false);
  });

  it('revert -m 1 HEAD 对普通提交报错；不带参数的 revert 报错', () => {
    const initial = resetCase(def);
    const withM = run(def, initial, 'git revert -m 1 HEAD');
    expect(withM.result.tone).toBe('error');
    expect(withM.result.output).toContain('mainline was specified but commit');
    const noArg = run(def, initial, 'git revert');
    expect(noArg.result.tone).toBe('error');
    expect(noArg.state.session.failedCommands).toBe(1);
  });
});

describe('模拟器核心语义回归', () => {
  const def = getCase('m1');

  it('修订解析：HEAD^ / HEAD^1 / HEAD~1 / ORIG_HEAD / 短 SHA', () => {
    const s = resetCase(def);
    expect(resolveRevision(s, 'HEAD')).toBe('c4f1e2a');
    expect(resolveRevision(s, 'HEAD^')).toBe('b7c2e10');
    expect(resolveRevision(s, 'HEAD^1')).toBe('b7c2e10');
    expect(resolveRevision(s, 'HEAD^2')).toBe('f2c9b03');
    expect(resolveRevision(s, 'HEAD~1')).toBe('b7c2e10');
    expect(resolveRevision(s, 'ORIG_HEAD')).toBe('b7c2e10');
    expect(resolveRevision(s, 'c4f1')).toBe('c4f1e2a');
    expect(resolveRevision(s, 'nope')).toBeNull();
  });

  it('三种 reset 模式对 HEAD / 暂存区 / 工作区的影响不同', () => {
    const initial = resetCase(def);
    const badTree = treeOf(initial, 'c4f1e2a');

    const soft = run(def, initial, 'git reset --soft HEAD^1').state;
    expect(branchHead(soft, 'main')).toBe('b7c2e10');
    expect(sameTree(soft.stage, badTree)).toBe(true);
    expect(sameTree(soft.working, badTree)).toBe(true);
    expect(sameTree(soft.stage, treeOf(soft, 'b7c2e10'))).toBe(false);

    const mixed = run(def, initial, 'git reset --mixed HEAD^1').state;
    expect(branchHead(mixed, 'main')).toBe('b7c2e10');
    expect(sameTree(mixed.stage, treeOf(mixed, 'b7c2e10'))).toBe(true);
    expect(sameTree(mixed.working, badTree)).toBe(true);

    const hard = run(def, initial, 'git reset --hard HEAD^1').state;
    expect(branchHead(hard, 'main')).toBe('b7c2e10');
    expect(sameTree(hard.stage, treeOf(hard, 'b7c2e10'))).toBe(true);
    expect(sameTree(hard.working, treeOf(hard, 'b7c2e10'))).toBe(true);
    expect(branchHead(hard, 'feature/gift-card')).toBe('f2c9b03');
  });

  it('merge 冲突后 git merge --abort 回到合并前；git add 不会替用户解决冲突', () => {
    const initial = resetCase(def);
    const before = run(def, initial, 'git reset --hard HEAD^1').state;
    const conflict = run(def, before, 'git merge feature/gift-card').state;
    expect(conflict.merge?.conflicts).toHaveLength(1);

    const addAttempt = run(def, conflict, 'git add src/checkout.js');
    expect(addAttempt.result.tone).toBe('error');
    expect(addAttempt.state.merge?.conflicts).toHaveLength(1);

    const commitAttempt = run(def, conflict, 'git commit -m "try"');
    expect(commitAttempt.result.tone).toBe('error');
    expect(commitAttempt.result.output).toContain('unmerged files');

    const aborted = run(def, conflict, 'git merge --abort');
    expect(aborted.result.tone).toBe('success');
    expect(aborted.state.merge).toBeNull();
    expect(branchHead(aborted.state, 'main')).toBe('b7c2e10');
    expect(sameTree(aborted.state.working, treeOf(aborted.state, 'b7c2e10'))).toBe(true);
    expect(branchHead(aborted.state, 'feature/gift-card')).toBe('f2c9b03');
  });

  it('未解决冲突时 switch 被阻止；解决后可完成合并', () => {
    const initial = resetCase(def);
    let state = run(def, initial, 'git reset --hard HEAD^1').state;
    state = run(def, state, 'git merge feature/gift-card').state;
    const sw = run(def, state, 'git switch feature/gift-card');
    expect(sw.result.tone).toBe('error');
    expect(sw.result.output).toContain('合并还有未解决的冲突');

    const asTheirs = resolveCaseConflict(def, state, 'src/checkout.js', 'theirs').state;
    const merged = run(def, asTheirs, 'git commit -m "resolve theirs"').state;
    expect(goalMap(def, merged)['both-features']).toBe(false);
    expect(run(def, merged, 'git push origin main').result.tone).toBe('error');
  });

  it('status / log / branch / reflog 输出可用信息', () => {
    const s0 = resetCase(def);
    const status = run(def, s0, 'git status');
    expect(status.result.tone).toBe('success');
    expect(status.result.output).toContain('On branch main');
    expect(status.result.output).toContain("ahead of 'origin/main' by 3 commits");
    expect(status.result.output).toContain('nothing to commit, working tree clean');

    const log = run(def, s0, 'git log --oneline --all');
    expect(log.result.output).toContain('HEAD -> main');
    expect(log.result.output).toContain('feature/gift-card');
    expect(log.result.output).toContain('origin/main');
    expect(log.result.output).toContain('c4f1e2a');

    const branch = run(def, s0, 'git branch');
    expect(branch.result.output).toContain('* main');
    expect(branch.result.output).toContain('feature/gift-card');

    const reflog = run(def, s0, 'git reflog');
    expect(reflog.result.output).toContain('HEAD@{0}: commit (merge)');

    const afterReset = run(def, s0, 'git reset --hard HEAD^1').state;
    const logAfter = run(def, afterReset, 'git log --oneline --all').result.output;
    expect(logAfter).not.toContain('c4f1e2a');
    expect(logAfter).toContain('origin/main');
  });

  it('git commit 对空提交/缺说明给出错误；clear 不改变状态', () => {
    const s0 = resetCase(def);
    const action = run(def, s0, 'git reset --hard HEAD^1').state;
    const nothing = run(def, action, 'git commit -m "empty"');
    expect(nothing.result.tone).toBe('error');
    expect(nothing.result.output).toContain('nothing to commit');
    const cleared = runCaseCommand(def, s0, 'clear');
    expect(cleared.clear).toBe(true);
    expect(cleared.state).toBe(s0);
  });
});
