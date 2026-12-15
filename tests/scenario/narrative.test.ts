/**
 * tests/scenario/narrative.test.ts — rule-keyed narrative templates (Todo 4).
 *
 * Contract: every rule has a template; generated copy interpolates computed
 * evidence (no EVT-04 / 312.4 / D17 preset literals anywhere); the R1
 * predicate states the corrected contract (≥12 intervals against the
 * per-turbine baseline mean); the explanation carries the honesty label
 * 规则模板生成，需人工确认; non-fault rules carry no fault candidates.
 */
import { describe, expect, test } from 'bun:test';
import { generateBaseWeather, TURBINE_IDS } from '../../src/scenario/weather';
import { generateBaseTurbine } from '../../src/scenario/base';
import { applyInjections, computeGeneratedBaselines } from '../../src/scenario/inject';
import { convergeAll } from '../../src/domain/converge';
import { buildEvidenceStats } from '../../src/scenario/evidence';
import {
  buildScenarioNarrative,
  narrativeRulePredicates,
  narrativeRuleGuards,
} from '../../src/scenario/narrative';
import type { CalendarEntry, EventRecord, RawAlarm, TurbineSeries } from '../../src/domain/types';
import type { Injection, ScenarioWindow } from '../../src/scenario/config';

const SEED = 20261213;

// ---------------------------------------------------------------------------
// Fixtures: one clean-turbine scenario per rule
// ---------------------------------------------------------------------------

function buildBase(): Record<string, TurbineSeries> {
  const { timestamps, wsBase, wdBase, ambTBase } = generateBaseWeather(SEED);
  const series: Record<string, TurbineSeries> = {};
  for (const tid of TURBINE_IDS) {
    series[tid] = generateBaseTurbine(tid, timestamps, wsBase, wdBase, ambTBase);
  }
  return series;
}

function inj(
  id: string,
  archetype: string,
  turbineId: string,
  window: ScenarioWindow,
  magnitude: Record<string, unknown>,
): Injection {
  return { id, archetype, turbineId, window, magnitude } as Injection;
}

const W = (startDay: number, startHour: number, endDay: number, endHour: number): ScenarioWindow => ({
  startDay,
  startHour,
  endDay,
  endHour,
});

interface NarrativeFixture {
  event: EventRecord;
  narrativeText: string;
  stats: ReturnType<typeof buildEvidenceStats>;
}

function buildNarrativeFor(injection: Injection): ReturnType<typeof buildScenarioNarrative> & FixtureExtras {
  const series = buildBase();
  const calendar = applyInjections(series, [injection], SEED);
  const baselines = computeGeneratedBaselines(series, [injection]);
  const { alarms, events } = convergeAll(TURBINE_IDS.map((t) => series[t]), baselines, calendar);
  const event = events.find((e) => e.turbineId === injection.turbineId)!;
  const stats = buildEvidenceStats({
    event,
    series: series[injection.turbineId],
    baseline: baselines.find((b) => b.turbineId === injection.turbineId)!,
    alarms,
    calendar,
  });
  const narrative = buildScenarioNarrative({ event, stats });
  const narrativeText = JSON.stringify(narrative);
  return { ...narrative, narrativeText, stats, event };
}

interface FixtureExtras {
  narrativeText: string;
  stats: ReturnType<typeof buildEvidenceStats>;
  event: EventRecord;
}

const RULE_FIXTURES: Record<string, () => ReturnType<typeof buildNarrativeFor>> = {
  R1: () => buildNarrativeFor(inj('n-r1', 'R1', 'WT-01', W(5, 10, 5, 12), { oilResidualC: 11, vibAddMmS: 2 })),
  R2: () => buildNarrativeFor(inj('n-r2', 'R2', 'WT-02', W(6, 10, 6, 11), { asymDeg: 3, pmcRatio: 2.5 })),
  R3: () => buildNarrativeFor(inj('n-r3', 'R3', 'WT-03', W(7, 0, 7, 32 / 6), { biasDeg: 13, spikeDeg: 26 })),
  R4: () => buildNarrativeFor(inj('n-r4', 'R4', 'WT-04', W(8, 10, 8, 12), { deficitPct: -20 })),
  DQ1: () => buildNarrativeFor(inj('n-dq1', 'DQ1', 'WT-05', W(9, 6, 9, 9), { frozenWdDeg: 200, nacelleOffsetDeg: 25 })),
  DQ2: () => buildNarrativeFor(inj('n-dq2', 'DQ2', 'WT-06', W(10, 0, 10, 3), { gapLengths: [6, 8] })),
  XC1: () => buildNarrativeFor(inj('n-xc1', 'XC1', 'WT-07', W(11, 13, 11, 14), { capFraction: 0.6 })),
  MN1: () => buildNarrativeFor(inj('n-mn1', 'MN1', 'WT-08', W(12, 8, 12, 9), {})),
  BEN1: () => buildNarrativeFor(inj('n-ben1', 'BEN1', 'WT-09', W(13, 10, 13, 11), { recipe: 'A2' })),
};

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

describe('buildScenarioNarrative — one template per rule', () => {
  for (const [ruleId, build] of Object.entries(RULE_FIXTURES)) {
    test(`${ruleId} template builds from computed evidence`, () => {
      const narrative = build();
      expect(narrative.ruleId).toBe(ruleId);
      expect(narrative.headline.length).toBeGreaterThan(0);
      expect(narrative.summary.length).toBeGreaterThan(0);
      expect(narrative.explanation.length).toBeGreaterThan(0);
      expect(narrative.falsifiers.length).toBeGreaterThan(0);
      expect(narrative.citations.length).toBeGreaterThan(0);
      expect(narrative.actionNote.length).toBeGreaterThan(0);
      expect(narrative.predicate).toBe(narrativeRulePredicates[ruleId]);
      expect(narrative.guards).toEqual([...narrativeRuleGuards[ruleId]]);
      expect(narrative.label).toBe('规则模板生成，需人工确认');
      expect(narrative.explanation).toContain(narrative.label);
      // The narrative references the event's own turbine, never a preset one.
      expect(narrative.summary).toContain(narrative.event.turbineId);
    });
  }

  test('R1 predicate is the corrected contract: ≥12 intervals against the baseline mean', () => {
    expect(narrativeRulePredicates.R1).toContain('≥12');
    expect(narrativeRulePredicates.R1).toContain('基线拟合均值');
    expect(narrativeRulePredicates.R1).not.toContain('≥6');
    expect(narrativeRulePredicates.R1).not.toContain('T_expected');
  });

  test('R1 explanation interpolates the computed oil evidence', () => {
    const narrative = RULE_FIXTURES.R1();
    const oil = narrative.stats.find((stat) => stat.id === 'oil')!;
    expect(narrative.explanation).toContain(`${oil.observed}°C`);
    expect(narrative.explanation).toContain(`${oil.baseline}°C`);
  });

  test('confirmed fault rules list candidates; non-fault rules do not', () => {
    expect(RULE_FIXTURES.R1().candidates.length).toBe(3);
    expect(RULE_FIXTURES.R2().candidates.length).toBe(2);
    expect(RULE_FIXTURES.R3().candidates.length).toBe(2);
    expect(RULE_FIXTURES.R4().candidates.length).toBe(2);
    expect(RULE_FIXTURES.BEN1().candidates.length).toBe(2);

    for (const ruleId of ['DQ1', 'DQ2', 'XC1', 'MN1']) {
      const narrative = RULE_FIXTURES[ruleId]();
      expect(narrative.candidates).toHaveLength(0);
      expect(narrative.emptyDifferential.length).toBeGreaterThan(0);
    }
  });

  test('tones match the classification', () => {
    expect(RULE_FIXTURES.R1().tone).toBe('anomaly');
    expect(RULE_FIXTURES.R2().tone).toBe('anomaly');
    expect(RULE_FIXTURES.R3().tone).toBe('anomaly');
    expect(RULE_FIXTURES.R4().tone).toBe('anomaly');
    expect(RULE_FIXTURES.DQ1().tone).toBe('quality');
    expect(RULE_FIXTURES.DQ2().tone).toBe('quality');
    expect(RULE_FIXTURES.XC1().tone).toBe('constraint');
    expect(RULE_FIXTURES.MN1().tone).toBe('maintenance');
    expect(RULE_FIXTURES.BEN1().tone).toBe('normal');
  });

  test('generated content contains no preset per-turbine literals', () => {
    for (const build of Object.values(RULE_FIXTURES)) {
      const narrative = build();
      expect(narrative.narrativeText).not.toContain('EVT-04');
      expect(narrative.narrativeText).not.toContain('312.4');
      expect(narrative.narrativeText).not.toContain('D17');
      expect(narrative.narrativeText).not.toContain('D9');
      expect(narrative.narrativeText).not.toContain('AI 草稿');
    }
  });

  test('DQ1 narrative quotes the computed frozen reading and motion', () => {
    const narrative = RULE_FIXTURES.DQ1();
    expect(narrative.summary).toContain('200°');
    expect(narrative.summary).toContain('25°');
    expect(narrative.summary).toContain('3h');
  });

  test('XC1 narrative quotes the computed cap ratio, not a curtailment constant', () => {
    const narrative = RULE_FIXTURES.XC1();
    expect(narrative.summary).toContain('0.6比值');
    expect(narrative.explanation).not.toContain('18 个即 3 小时');
  });
});
