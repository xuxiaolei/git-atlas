import { describe, expect, it } from 'vitest';
import {
  COMMANDS,
  COMMAND_GROUPS,
  COMMAND_IDS,
  EDGE_KINDS,
  GRAPH_EDGES,
  GRAPH_POSITIONS,
  GRAPH_VIEW,
  ORDERED_COMMANDS,
  TOTAL_PARAM_LEAVES,
  edgesOf,
  getCommand,
  getGroup,
  neighborsOf,
} from '../data/commands';
import { LEARNING_STAGES, getStage } from '../data/curriculum';
import { ALL_CASES, SCENARIO_MODULES, getCase, moduleOfCase } from '../data/catalog';

describe('命令知识数据（知识图谱 + 参数脑图）', () => {
  it('收录 15 个命令，全部按学习顺序排列且归属有效分组', () => {
    expect(COMMAND_IDS).toHaveLength(15);
    expect(ORDERED_COMMANDS).toHaveLength(15);
    const groupIds = new Set(COMMAND_GROUPS.map((group) => group.id));
    for (const id of COMMAND_IDS) {
      expect(COMMANDS[id].id).toBe(id);
      expect(groupIds.has(COMMANDS[id].group)).toBe(true);
      expect(getGroup(COMMANDS[id].group).label.length).toBeGreaterThan(0);
    }
  });

  it('每个命令都有可读的简介、区域、坑点与至少两组参数脑图', () => {
    for (const doc of ORDERED_COMMANDS) {
      expect(doc.name.startsWith('git ')).toBe(true);
      expect(doc.tagline.length).toBeGreaterThan(4);
      expect(doc.summary.length).toBeGreaterThan(20);
      expect(doc.zone.length).toBeGreaterThan(0);
      expect(doc.pitfall.length).toBeGreaterThan(10);
      expect(doc.params.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('参数节点 id 唯一，且每个叶子都写清区别与场景', () => {
    const leafIds = new Set<string>();
    let count = 0;
    for (const doc of ORDERED_COMMANDS) {
      const groupIds = new Set<string>();
      for (const group of doc.params) {
        expect(groupIds.has(group.id)).toBe(false);
        groupIds.add(group.id);
        expect(group.label.length).toBeGreaterThan(0);
        expect(group.hint.length).toBeGreaterThan(0);
        expect(group.leaves.length).toBeGreaterThanOrEqual(2);
        for (const leaf of group.leaves) {
          expect(leafIds.has(leaf.id)).toBe(false);
          leafIds.add(leaf.id);
          expect(leaf.syntax.length).toBeGreaterThan(0);
          expect(leaf.title.length).toBeGreaterThan(2);
          expect(leaf.distinction.length).toBeGreaterThan(10);
          expect(leaf.scenario.length).toBeGreaterThan(6);
          count += 1;
        }
      }
    }
    expect(count).toBe(TOTAL_PARAM_LEAVES);
  });

  it('getCommand 对空值与不存在的 id 返回 undefined', () => {
    expect(getCommand(null)).toBeUndefined();
    expect(getCommand('')).toBeUndefined();
    expect(getCommand('does-not-exist')).toBeUndefined();
    expect(getCommand('reset')?.name).toBe('git reset');
  });
});

describe('知识图谱：节点坐标与关系边', () => {
  it('每个命令都有落在画布范围内的坐标', () => {
    for (const id of COMMAND_IDS) {
      const pos = GRAPH_POSITIONS[id];
      expect(pos).toBeDefined();
      expect(pos.x).toBeGreaterThan(40);
      expect(pos.x).toBeLessThan(GRAPH_VIEW.width - 40);
      expect(pos.y).toBeGreaterThan(30);
      expect(pos.y).toBeLessThan(GRAPH_VIEW.height - 30);
    }
  });

  it('节点之间不重叠（中心距离至少大于一个节点的高度）', () => {
    const points = COMMAND_IDS.map((id) => GRAPH_POSITIONS[id]);
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const dx = Math.abs(points[i].x - points[j].x);
        const dy = Math.abs(points[i].y - points[j].y);
        // 节点为 112×42 的胶囊，两个方向同时过近才算重叠（大致判断）
        expect(dx > 118 || dy > 52).toBe(true);
      }
    }
  });

  it('关系边 id 唯一、端点有效、类型合法、短标签非空且无自环', () => {
    const edgeIds = new Set<string>();
    const validIds = new Set<string>(COMMAND_IDS);
    const validKinds = new Set<string>(EDGE_KINDS.map((kind) => kind.id));
    for (const edge of GRAPH_EDGES) {
      expect(edgeIds.has(edge.id)).toBe(false);
      edgeIds.add(edge.id);
      expect(validIds.has(edge.from)).toBe(true);
      expect(validIds.has(edge.to)).toBe(true);
      expect(edge.from).not.toBe(edge.to);
      expect(validKinds.has(edge.kind)).toBe(true);
      expect(edge.label.length).toBeGreaterThan(4);
      expect(edge.short.length).toBeGreaterThan(1);
    }
  });

  it('每个命令至少连着一条关系，且邻居与边查询一致', () => {
    for (const id of COMMAND_IDS) {
      const edges = edgesOf(id);
      expect(edges.length).toBeGreaterThan(0);
      const neighbors = neighborsOf(id);
      for (const edge of edges) {
        const other = edge.from === id ? edge.to : edge.from;
        expect(neighbors.has(other)).toBe(true);
      }
    }
    expect(neighborsOf('reset').has('reflog')).toBe(true);
    expect(neighborsOf('reset').has('push')).toBe(true);
    expect(edgesOf('reset').some((edge) => edge.kind === 'danger')).toBe(true);
  });
});

describe('学习路线', () => {
  it('6 站路线 id 唯一，命令 / 图谱 / 脑图引用均存在', () => {
    expect(LEARNING_STAGES).toHaveLength(6);
    const ids = new Set<string>();
    for (const stage of LEARNING_STAGES) {
      expect(ids.has(stage.id)).toBe(false);
      ids.add(stage.id);
      expect(stage.title.length).toBeGreaterThan(4);
      expect(stage.tagline.length).toBeGreaterThan(6);
      expect(stage.goal.length).toBeGreaterThan(10);
      expect(stage.concepts.length).toBeGreaterThanOrEqual(3);
      expect(stage.selfCheck.length).toBeGreaterThan(8);
      expect(stage.commands.length).toBeGreaterThanOrEqual(3);
      for (const id of stage.commands) {
        expect(COMMANDS[id]).toBeDefined();
      }
      expect(COMMANDS[stage.graphFocus]).toBeDefined();
      expect(COMMANDS[stage.mindmap]).toBeDefined();
      if (stage.task) {
        expect(stage.task.to.startsWith('/')).toBe(true);
        expect(stage.task.label.length).toBeGreaterThan(4);
        // 指向案例时必须是已存在的案例
        const matched = /^\/cases\/([a-z0-9]+)$/.exec(stage.task.to);
        if (matched) expect(getCase(matched[1])).toBeDefined();
      }
    }
    expect(LEARNING_STAGES[LEARNING_STAGES.length - 1].task?.to).toBe('/tasks');
    expect(getStage('reset')).toBeUndefined();
    expect(getStage('undo')?.id).toBe('undo');
  });

  it('学习路线覆盖了知识图谱中的全部命令', () => {
    const covered = new Set(LEARNING_STAGES.flatMap((stage) => stage.commands));
    for (const id of COMMAND_IDS) {
      expect(covered.has(id)).toBe(true);
    }
  });

  it('场景任务四个篇章全部上线，共 12 起案例且与学习路线互相引用', () => {
    expect(SCENARIO_MODULES).toHaveLength(4);
    expect(SCENARIO_MODULES.map((mod) => mod.id)).toEqual(['merge', 'revert', 'reset', 'force']);
    expect(ALL_CASES).toHaveLength(12);
    for (const mod of SCENARIO_MODULES) {
      expect(mod.desc.length).toBeGreaterThan(8);
      expect(mod.pre.length).toBeGreaterThanOrEqual(2);
      expect(ALL_CASES.filter((item) => item.module === mod.id)).toHaveLength(3);
    }
    for (const item of ALL_CASES) {
      expect(moduleOfCase(item).id).toBe(item.module);
    }
    // 学习路线第 3–5 站各指向一个真实案例，终点指向场景任务页
    const taskTargets = LEARNING_STAGES.map((stage) => stage.task?.to).filter(Boolean) as string[];
    expect(taskTargets.filter((to) => to.startsWith('/cases/'))).toHaveLength(3);
    expect(taskTargets).toContain('/cases/m1');
    expect(taskTargets).toContain('/cases/s1');
    expect(taskTargets).toContain('/cases/f1');
  });
});
