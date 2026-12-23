import type { BadgeInfo } from '../components/ReportModal';
import { Compass, RotateCcw, Shield, Target } from '../components/icons';
import type { GoalResult } from '../data/types';
import type { GitState } from '../sim/model';

/** 徽章图标映射：键与 ReportModal 的 BadgeInfo.key 保持一致 */
export const BADGE_ICONS = {
  solved: Target,
  safe: Shield,
  clean: RotateCcw,
  judge: Compass,
} as const;

/** 徽章说明（首页与复盘共用同一套口径） */
export const BADGE_GUIDE: { key: BadgeInfo['key']; label: string; desc: string; long: string }[] = [
  {
    key: 'solved',
    label: '目标达成',
    desc: '所有验收目标同时通过',
    long: '验收只看最终状态：HEAD 的父子关系、文件内容、远端引用是否一致，不要求命令写法逐字相同。',
  },
  {
    key: 'safe',
    label: '零越界',
    desc: '没有触发保护分支或仓库策略违规',
    long: '共享分支禁止任何强推；改写远端历史必须带 lease（裸 --force 会被仓库策略拒绝）；pre-push 校验还会拦截冲突标记与缺失能力。触发一次就会记入现场记录。',
  },
  {
    key: 'clean',
    label: '干净解法',
    desc: '整个会话没有失败的命令',
    long: '报错不扣目标，但会让「干净解法」熄灭。先看清楚现场，再敲下那一条命令。',
  },
  {
    key: 'judge',
    label: '判断准确',
    desc: '现场判断一次就选对方向',
    long: '开场判断决定你的第一步。选错不拦路，终端仍会解锁，但「判断准确」徽章不再点亮。',
  },
];

/**
 * 根据当前仓库状态与目标结果计算四枚徽章。
 * @param state 当前 Git 模拟状态
 * @param goals 验收目标结果
 * @returns 四枚徽章的达成情况
 */
export function computeBadges(state: GitState, goals: GoalResult[]): BadgeInfo[] {
  const solved = goals.length > 0 && goals.every((goal) => goal.passed);
  const session = state.session;
  return [
    { key: 'solved', label: '目标达成', desc: '所有验收目标同时通过', achieved: solved },
    { key: 'safe', label: '零越界', desc: '没有触发保护分支或仓库策略违规', achieved: session.violations.length === 0 },
    { key: 'clean', label: '干净解法', desc: '整个会话没有失败的命令', achieved: session.failedCommands === 0 },
    {
      key: 'judge',
      label: '判断准确',
      desc: '现场判断一次就选对方向',
      achieved: session.decisionResolved && session.decisionWrong === 0,
    },
  ];
}

/**
 * 统计已获得徽章数量。
 * @param badges 徽章列表
 * @returns 已达成徽章数量
 */
export function achievedBadgeCount(badges: BadgeInfo[]): number {
  return badges.filter((badge) => badge.achieved).length;
}
