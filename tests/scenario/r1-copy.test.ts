/**
 * tests/scenario/r1-copy.test.ts — R1 truth alignment (GAP-9, Todo 9).
 *
 * The R1 rule code (src/domain/rules.ts evaluateR1) requires a residual
 * against the per-turbine baseline mean sustained for ≥12 consecutive valid
 * intervals. The shipped preset events.json still carries the legacy
 * "≥6 个间隔 / T_expected" wording and its bytes must NOT change — the
 * convergeAll summary seam (Todo 5) keeps 'legacy' as the default so the
 * shipped file stays byte-identical. Every UI/docs surface instead states
 * the corrected predicate, and the shared formatRuleSummary helper
 * guarantees the DISPLAYED rule summary is corrected in both preset and
 * generated modes.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { convergeAll, getRuleSummary } from '../../src/domain/converge';
import { generatePresetRaw } from '../../src/scenario/preset';
import { TURBINE_IDS } from '../../src/scenario/weather';
import { narrativeRulePredicates } from '../../src/scenario/narrative';
import {
  caseContent,
  formatRuleSummary,
  rulePredicates,
} from '../../src/pages/diagnosis/diagnosis-content';
import type { EventRecord } from '../../src/domain/types';

const ROOT = join(__dirname, '../..');

const CORRECTED = getRuleSummary('R1', 'generated');
const LEGACY = getRuleSummary('R1');

function readSource(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf-8');
}

describe('R1 truth alignment (GAP-9)', () => {
  test('every R1 predicate copy states ≥12 intervals against the baseline mean', () => {
    for (const text of [CORRECTED, rulePredicates.R1, narrativeRulePredicates.R1]) {
      expect(text).toContain('≥12');
      expect(text).toContain('基线拟合均值');
      expect(text).not.toContain('≥6');
      expect(text).not.toContain('T_expected');
    }
  });

  test('convergeAll defaults to the legacy summary so shipped events.json bytes stay unchanged', () => {
    // The seam (Todo 5): legacy is the default; generated carries the fix.
    expect(LEGACY).toContain('≥6');
    expect(LEGACY).not.toContain('≥12');

    const raw = generatePresetRaw();
    const series = TURBINE_IDS.map((tid) => raw.series[tid]);
    const defaultRun = convergeAll(series, raw.baselines, raw.calendar);
    const r1Default = defaultRun.events.find((event) => event.rule_id === 'R1')!;
    expect(r1Default.rule_summary).toBe(LEGACY);

    const generatedRun = convergeAll(series, raw.baselines, raw.calendar, 'generated');
    const r1Generated = generatedRun.events.find((event) => event.rule_id === 'R1')!;
    expect(r1Generated.rule_summary).toBe(CORRECTED);
  });

  test('the shipped public/data/events.json still carries the legacy R1 bytes', () => {
    const shipped = readSource('public/data/events.json');
    const parsed: EventRecord[] = JSON.parse(shipped);
    const r1 = parsed.find((event) => event.rule_id === 'R1')!;
    expect(r1.rule_summary).toBe(LEGACY);
    expect(shipped).toContain('齿轮箱油温残差 > +8°C 持续 ≥6 个间隔');
  });

  test('formatRuleSummary corrects R1 in both modes and passes other rules through', () => {
    // Preset R1 event (legacy bytes on disk) → corrected display copy.
    expect(formatRuleSummary({ rule_id: 'R1', rule_summary: LEGACY })).toBe(CORRECTED);
    // Generated R1 event (already corrected) → same corrected display.
    expect(formatRuleSummary({ rule_id: 'R1', rule_summary: CORRECTED })).toBe(CORRECTED);
    // Non-R1 events pass through verbatim, whatever the mode produced.
    expect(formatRuleSummary({ rule_id: 'DQ1', rule_summary: getRuleSummary('DQ1') }))
      .toBe(getRuleSummary('DQ1'));
    expect(formatRuleSummary({ rule_id: 'ZZ', rule_summary: '自定义摘要' })).toBe('自定义摘要');
  });

  test('preset caseContent R1 falsifiers say ≥12, not ≥6', () => {
    const r1ConditionCopy = [
      ...caseContent['WT-03'].falsifiers,
      ...caseContent['WT-04'].falsifiers,
    ].join('');
    expect(r1ConditionCopy).toContain('≥12 个连续有效间隔');
    expect(r1ConditionCopy).not.toContain('≥6');
  });

  test('RuleCatalog R1 copy states ≥12 and the baseline mean', () => {
    const source = readSource('src/pages/model-card/RuleCatalog.tsx');
    expect(source).toContain('油温残差 gb_oil_t - 基线拟合均值 > +8°C，连续 ≥12 个有效点');
    expect(source).not.toContain('T_expected');
    // R2 keeps its own (correct) ≥6 wording — the fix is R1-specific.
    expect(source).toContain('变桨不对称 > 2.5°，≥6 个有效点');
  });

  test('docs/rule-spec.md R1 section states ≥12 and the baseline mean', () => {
    const spec = readSource('docs/rule-spec.md');
    const r1Section = spec.slice(spec.indexOf('### R1:'), spec.indexOf('### R2:'));
    expect(r1Section).toContain('≥12 consecutive valid intervals');
    expect(r1Section).toContain('baseline fitted mean');
    expect(r1Section).not.toContain('≥6');
    expect(r1Section).not.toContain('T_expected');
    // Neighboring rules keep their own (correct) ≥6 wording.
    expect(spec).toContain('≥6 valid intervals');
  });

  test('no R1 ≥6 / T_expected text is left in the diagnosis pages or RuleCatalog', () => {
    const uiFiles = [
      'src/pages/diagnosis/diagnosis-content.ts',
      'src/pages/diagnosis/RuleEvaluation.tsx',
      'src/pages/diagnosis/EvidenceTimeline.tsx',
      'src/pages/diagnosis/TurbineDiagnosisPage.tsx',
      'src/pages/diagnosis/TurbineHeader.tsx',
      'src/pages/diagnosis/LlmExplanation.tsx',
      'src/pages/diagnosis/DifferentialDiagnosis.tsx',
      'src/pages/diagnosis/SimilarCases.tsx',
      'src/pages/diagnosis/WhatsWouldChangeMyMind.tsx',
      'src/pages/model-card/RuleCatalog.tsx',
    ];
    for (const file of uiFiles) {
      const source = readSource(file);
      expect(source).not.toContain('≥6 个连续有效间隔', file);
      expect(source).not.toContain('T_expected', file);
    }
  });
});
