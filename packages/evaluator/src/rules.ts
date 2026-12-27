import { toShown, type Challenge, type ScenarioFile } from '@proofload/challenge-schema';
import {
  componentName,
  stableStringify,
  type Architecture,
  type Component,
  type Connection,
} from '@proofload/domain';
import { checkWithEngine, engineAdvice } from '@proofload/simulator-adapter';
import { designCost } from './cost.ts';

/** Kinds that keep data for good. */
export const STORES: ReadonlySet<string> = new Set(['database', 'sharded_db', 'object_storage']);

export interface RuleResult {
  ruleId: string;
  title: string;
  /** `fail` blocks a pass. `warn` is advice. */
  status: 'pass' | 'warn' | 'fail';
  message: string;
  componentIds: string[];
}

interface Problem {
  message: string;
  componentIds?: string[];
}
interface Rule {
  id: string;
  title: string;
  level: 'fail' | 'warn';
  passed: string;
  check: (challenge: Challenge, design: Architecture, scenario: ScenarioFile) => Problem[];
}

/** Everything a request of this type can reach, by default from any group of users. */
function reachable(
  design: Architecture,
  op: 'read' | 'write',
  from = design.nodes.filter((n) => n.kind === 'client').map((n) => n.id),
): Set<string> {
  const queue = [...from];
  const seen = new Set(queue);
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    for (const edge of design.edges) {
      const carries = !edge.on || edge.on === 'all' || edge.on === op;
      if (edge.from === id && carries && !seen.has(edge.to)) {
        seen.add(edge.to);
        queue.push(edge.to);
      }
    }
  }
  return seen;
}

const allowedFor = (challenge: Challenge, node: Component) =>
  challenge.components.find((c) => c.kind === node.kind);

const numberProblems = (challenge: Challenge, node: Component): Problem[] =>
  (allowedFor(challenge, node)?.editable ?? []).flatMap((field) => {
    const { param, label, min, max } = field;
    const stored = node.params?.[param];
    const value = typeof stored === 'number' ? toShown(field, stored) : stored;
    const ok = typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
    if (ok) return [];
    const message = `${label} on ${componentName(node)} must be a whole number from ${min} to ${max}.`;
    return [{ message, componentIds: [node.id] }];
  });

const choiceProblems = (challenge: Challenge, node: Component): Problem[] =>
  (allowedFor(challenge, node)?.choices ?? [])
    .filter((c) => !c.options.some((o) => o.value === node.params?.[c.param]))
    .map((c) => ({
      message: `Choose a valid option for "${c.label}" on ${componentName(node)}.`,
      componentIds: [node.id],
    }));

const reaches =
  (op: 'read' | 'write'): Rule['check'] =>
  (_challenge, design) => {
    const clients = design.nodes.filter((n) => n.kind === 'client');
    const cutOff = clients.filter((client) => {
      const ids = reachable(design, op, [client.id]);
      return !design.nodes.some((n) => STORES.has(n.kind) && ids.has(n.id));
    });
    if (clients.length > 0 && cutOff.length === 0) return [];
    const who =
      cutOff.length === clients.length ? 'the users' : cutOff.map(componentName).join(' and ');
    return [
      {
        message: `No ${op} path connects ${who} to a place that stores data.`,
        ...(cutOff.length < clients.length ? { componentIds: cutOff.map((n) => n.id) } : {}),
      },
    ];
  };

const CONNECTION_SETTINGS = [
  'timeoutMs',
  'retries',
  'fallback',
] as const satisfies (keyof Connection)[];

export const RULES: Rule[] = [
  {
    id: 'engine-valid',
    title: 'The diagram can be simulated',
    level: 'fail',
    passed: 'Every connection is valid.',
    check: (_challenge, design, scenario) =>
      checkWithEngine(design, scenario).map((i) => ({
        message: i.message,
        ...(i.componentId ? { componentIds: [i.componentId] } : {}),
      })),
  },
  {
    id: 'allowed-components',
    title: 'Only the available components are used',
    level: 'fail',
    passed: 'Every component is available in this challenge.',
    check: (challenge, design) => {
      const problems: Problem[] = design.nodes
        .filter((n) => !allowedFor(challenge, n))
        .map((n) => ({
          message: `${componentName(n)} is not available in this challenge.`,
          componentIds: [n.id],
        }));
      for (const allowed of challenge.components) {
        const used = design.nodes.filter((n) => n.kind === allowed.kind);
        if (used.length > allowed.maxCount) {
          problems.push({
            message: `Use at most ${allowed.maxCount} × ${allowed.label}. You have ${used.length}.`,
            componentIds: used.map((n) => n.id),
          });
        }
      }
      return problems;
    },
  },
  {
    id: 'original-users',
    title: 'The groups of users are unchanged',
    level: 'fail',
    passed: 'Every group of users in the brief is in the diagram.',
    check: (challenge, design) => {
      const expected = challenge.start.nodes.filter((n) => n.kind === 'client');
      const actual = design.nodes.filter((n) => n.kind === 'client');
      const missing = expected.filter((e) => !actual.some((n) => n.id === e.id));
      const extra = actual.filter((n) => !expected.some((e) => e.id === n.id));
      return [
        ...missing.map((n) => ({ message: `${componentName(n)} is missing from the diagram.` })),
        ...extra.map((n) => ({
          message: `${componentName(n)} is not part of this challenge.`,
          componentIds: [n.id],
        })),
      ];
    },
  },
  {
    id: 'fixed-settings',
    title: 'Settings fixed by the challenge are unchanged',
    level: 'fail',
    passed: 'Speeds and limits match the brief.',
    check: (challenge, design) =>
      design.nodes.flatMap((node) => {
        const allowed = allowedFor(challenge, node);
        if (!allowed) return [];
        const editable = new Set([...allowed.editable, ...allowed.choices].map((e) => e.param));
        const names = new Set([...Object.keys(allowed.given), ...Object.keys(node.params ?? {})]);
        return [...names]
          .filter(
            (name) =>
              !editable.has(name) &&
              stableStringify(node.params?.[name]) !== stableStringify(allowed.given[name]),
          )
          .map((name) => ({
            message: `"${name}" on ${componentName(node)} is fixed in this challenge.`,
            componentIds: [node.id],
          }));
      }),
  },
  {
    id: 'setting-range',
    title: 'Settings are within their limits',
    level: 'fail',
    passed: 'Every setting is within its limits.',
    check: (challenge, design) =>
      design.nodes.flatMap((node) =>
        numberProblems(challenge, node).concat(choiceProblems(challenge, node)),
      ),
  },
  {
    id: 'connection-settings',
    title: 'Connections use only the available settings',
    level: 'fail',
    passed: 'Connection settings match the brief.',
    check: (challenge, design) => {
      const allowed = new Set<string>(challenge.connectionSettings);
      const nameOf = (id: string) => {
        const node = design.nodes.find((n) => n.id === id);
        return node ? componentName(node) : id;
      };
      return design.edges.flatMap((edge) =>
        CONNECTION_SETTINGS.filter((s) => edge[s] !== undefined && !allowed.has(s)).map((s) => ({
          message: `"${s}" cannot be set between ${nameOf(edge.from)} and ${nameOf(edge.to)}.`,
          componentIds: [edge.from, edge.to],
        })),
      );
    },
  },
  {
    id: 'reads-reach-database',
    title: 'Reads can reach the stored data',
    level: 'fail',
    passed: 'There is a read path from the users to the stored data.',
    check: reaches('read'),
  },
  {
    id: 'writes-reach-database',
    title: 'Writes can reach the stored data',
    level: 'fail',
    passed: 'There is a write path from the users to the stored data.',
    check: reaches('write'),
  },
  {
    id: 'stores-are-filled',
    title: 'Data that is read is also written',
    level: 'fail',
    passed: 'Something writes to every place that is read.',
    check: (_challenge, design) => {
      const stores = design.nodes.filter((n) => STORES.has(n.kind));
      // With one store, the write path rule already covers this.
      if (stores.length < 2) return [];
      const reads = reachable(design, 'read');
      const writes = reachable(design, 'write');
      return stores
        .filter((n) => reads.has(n.id) && !writes.has(n.id))
        .map((n) => ({
          message: `${componentName(n)} is read, but nothing writes to it, so it stays empty.`,
          componentIds: [n.id],
        }));
    },
  },
  {
    id: 'complexity-budget',
    title: 'The design fits the complexity budget',
    level: 'fail',
    passed: 'The design is within budget.',
    check: (challenge, design) => {
      const cost = designCost(challenge, design);
      const budget = challenge.requirements.budgetPoints;
      return cost > budget
        ? [{ message: `The design uses ${cost} points. The budget is ${budget}.` }]
        : [];
    },
  },
  {
    id: 'unused-components',
    title: 'Every component is in use',
    level: 'warn',
    passed: 'Every component handles requests.',
    check: (_challenge, design) => {
      const used = new Set([...reachable(design, 'read'), ...reachable(design, 'write')]);
      return design.nodes
        .filter((n) => !used.has(n.id))
        .map((n) => ({
          message: `${componentName(n)} receives no requests.`,
          componentIds: [n.id],
        }));
    },
  },
  {
    id: 'simulator-advice',
    title: 'Settings and connections have an effect',
    level: 'warn',
    passed: 'The simulator sees nothing unusual.',
    check: (_challenge, design, scenario) =>
      engineAdvice(design, scenario).map((a) => ({
        message: a.message,
        ...(a.componentId ? { componentIds: [a.componentId] } : {}),
      })),
  },
  {
    id: 'cache-receives-reads',
    title: 'Caches can serve reads',
    level: 'warn',
    passed: 'No cache receives only writes.',
    check: (_challenge, design) => {
      const reads = reachable(design, 'read');
      const writes = reachable(design, 'write');
      return design.nodes
        .filter((n) => n.kind === 'cache' && writes.has(n.id) && !reads.has(n.id))
        .map((n) => ({
          message: `${componentName(n)} receives only writes. Route reads to it so it can serve them.`,
          componentIds: [n.id],
        }));
    },
  },
  {
    id: 'single-service-instance',
    title: 'No service runs as a single instance',
    level: 'warn',
    passed: 'Losing one service instance does not stop the system.',
    check: (_challenge, design) =>
      design.nodes
        .filter((n) => n.kind === 'service' && n.params?.instances === 1)
        .map((n) => ({
          message: `${componentName(n)} has one instance, so one crash stops it.`,
          componentIds: [n.id],
        })),
  },
];

/** The rules that make sense without a challenge. */
export const GENERAL_RULES: ReadonlySet<string> = new Set([
  'engine-valid',
  'setting-range',
  'unused-components',
  'simulator-advice',
  'cache-receives-reads',
  'single-service-instance',
]);

/** Runs every rule, or only the named ones. The scenario only supplies valid traffic for the engine's own checks. */
export const runRules = (
  challenge: Challenge,
  design: Architecture,
  scenario: ScenarioFile,
  only?: ReadonlySet<string>,
): RuleResult[] =>
  RULES.filter((rule) => !only || only.has(rule.id)).map((rule) => {
    const problems = rule.check(challenge, design, scenario);
    return {
      ruleId: rule.id,
      title: rule.title,
      status: problems.length === 0 ? 'pass' : rule.level,
      message: problems.length === 0 ? rule.passed : problems.map((p) => p.message).join(' '),
      componentIds: [...new Set(problems.flatMap((p) => p.componentIds ?? []))],
    };
  });

export const hasBlockingFailure = (rules: RuleResult[]): boolean =>
  rules.some((r) => r.status === 'fail');
