/**
 * 场景任务目录：汇总四个篇章（合并 / 回滚 / 重置 / 强制推送）的全部 12 起事故案例，
 * 并提供篇章元信息、查找与按篇章过滤的工具函数。
 */
import type { CaseAccent, CaseDefinition, CaseId, ScenarioModuleId } from './types';
import { MERGE_CASES } from './cases';
import { REVERT_CASES } from './cases-revert';
import { RESET_CASES } from './cases-reset';
import { FORCE_CASES } from './cases-force';

/** 一个篇章（模块）的展示信息 */
export interface ScenarioModule {
  id: ScenarioModuleId;
  /** 篇章编号，如 MODULE 01 */
  code: string;
  /** 一句话定位，如 「高压排障」 */
  kicker: string;
  /** 完整标题，如 「事故现场 · 合并篇」 */
  title: string;
  /** 简称，用于标签与页脚 */
  short: string;
  /** 篇章简介 */
  desc: string;
  accent: CaseAccent;
  /** 先修建议：参数脑图入口 */
  pre: { label: string; to: string }[];
  /** 先修建议：知识图谱入口 */
  graph: { label: string; to: string };
  /** 篇章内案例路线，如 「M1 … → M2 …」 */
  path: string;
}

export const SCENARIO_MODULES: ScenarioModule[] = [
  {
    id: 'merge',
    code: 'MODULE 01',
    kicker: '高压排障',
    title: '事故现场 · 合并篇',
    short: '合并篇',
    desc: '三起真实会发生的合并烂摊子：坏合并已经提交、误合已经推送、快进发布要整体撤回。每案都在隔离的模拟仓库里完成，先读拓扑、做判断，再亲手用真实命令修好它。',
    accent: 'coral',
    pre: [
      { label: 'merge', to: '/mindmap?cmd=merge' },
      { label: 'reset', to: '/mindmap?cmd=reset' },
      { label: 'revert', to: '/mindmap?cmd=revert' },
    ],
    graph: { label: 'merge', to: '/graph?focus=merge' },
    path: 'M1 坏合并 → M2 误合已推送 → M3 快进撤回',
  },
  {
    id: 'revert',
    code: 'MODULE 02',
    kicker: '追加历史',
    title: '事故现场 · 回滚篇',
    short: '回滚篇',
    desc: '共享分支上的历史只增不减：合并上线后要撤回、回滚过头只恢复其中一项、夹心回滚不能碰中间的修复。三案都围绕 revert 展开——选对主线父提交、对回滚提交再回滚、按从新到旧反向应用。',
    accent: 'amber',
    pre: [
      { label: 'revert', to: '/mindmap?cmd=revert' },
      { label: 'merge', to: '/mindmap?cmd=merge' },
      { label: 'push', to: '/mindmap?cmd=push' },
    ],
    graph: { label: 'revert', to: '/graph?focus=revert' },
    path: 'R1 合并回滚 → R2 revert 的回滚 → R3 多提交夹心回滚',
  },
  {
    id: 'reset',
    code: 'MODULE 03',
    kicker: '本地倒带',
    title: '事故现场 · 重置篇',
    short: '重置篇',
    desc: '三起 reset 误操作与后悔药：WIP 提交要撤回但改动得留在暂存区、--hard 误删三个本地提交靠 reflog 找回、本地误合实验分支用 ORIG_HEAD 干净撤回。核心是分清 --soft / --mixed / --hard 以及「推没推」。',
    accent: 'blue',
    pre: [
      { label: 'reset', to: '/mindmap?cmd=reset' },
      { label: 'reflog', to: '/mindmap?cmd=reflog' },
      { label: 'merge', to: '/mindmap?cmd=merge' },
    ],
    graph: { label: 'reset', to: '/graph?focus=reset' },
    path: 'S1 三档模式 → S2 reflog 找回 → S3 撤回本地合并',
  },
  {
    id: 'force',
    code: 'MODULE 04',
    kicker: '改写远端',
    title: '事故现场 · 强制推送篇',
    short: '强制推送篇',
    desc: '三起与强推有关的事故：个人分支整理历史后怎么安全重推、共用分支上 stale info 如何拦下覆盖、误强推之后怎样用 reflog + lease 恢复原状。练的是对远端状态的敬畏与判断。',
    accent: 'indigo',
    pre: [
      { label: 'push', to: '/mindmap?cmd=push' },
      { label: 'fetch', to: '/mindmap?cmd=fetch' },
      { label: 'reset', to: '/mindmap?cmd=reset' },
    ],
    graph: { label: 'push', to: '/graph?focus=push' },
    path: 'F1 lease 重推 → F2 stale info 整合 → F3 恢复误强推',
  },
];

/** 全部 12 起事故案例（按篇章与篇章内顺序排列） */
export const ALL_CASES: CaseDefinition[] = [...MERGE_CASES, ...REVERT_CASES, ...RESET_CASES, ...FORCE_CASES];

/** 按案例 id 取定义 */
export function getCase(id: string | undefined): CaseDefinition | undefined {
  if (!id) return undefined;
  return ALL_CASES.find((item) => item.id === id);
}

/** 取某个篇章的全部案例 */
export function casesOfModule(moduleId: ScenarioModuleId): CaseDefinition[] {
  return ALL_CASES.filter((item) => item.module === moduleId);
}

/** 取某个篇章的展示信息 */
export function moduleOf(moduleId: ScenarioModuleId): ScenarioModule {
  const found = SCENARIO_MODULES.find((item) => item.id === moduleId);
  if (!found) throw new Error(`未知的篇章：${moduleId}`);
  return found;
}

/** 取某起案例所属的篇章信息 */
export function moduleOfCase(def: CaseDefinition): ScenarioModule {
  return moduleOf(def.module);
}

/** 取某起案例的下一篇（跨篇章时继续向后），已是最后一篇则返回 undefined */
export function nextCaseOf(id: CaseId): CaseDefinition | undefined {
  const index = ALL_CASES.findIndex((item) => item.id === id);
  if (index < 0) return undefined;
  return ALL_CASES[index + 1];
}
