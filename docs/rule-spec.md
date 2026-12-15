# Rule Specification

> Exact thresholds, guards, and dispositions for the wind-ops-demo alarm convergence engine.
> All rules are deterministic and explainable. No LLM classification. No accuracy claims.

## Raw Alarm Layer (A1-A8)

Raw alarms are emitted per interval (A1-A5, A7) or per edge (A6, A8). Total: **218 alarms** across 10 turbines over 30 days at 10-minute resolution.

### A1: Gearbox Oil Temperature High
- **Threshold**: `gb_oil_t > 75°C`
- **Emission**: Per interval
- **Rationale**: Gearbox oil above 75°C indicates potential lubrication or bearing issues
- **Total**: 50 alarms (WT-03: 44, WT-04: 6)

### A2: Generator Winding Temperature High
- **Threshold**: `gen_t > 110°C`
- **Emission**: Per interval
- **Rationale**: Generator winding above 110°C risks insulation damage
- **Total**: 6 alarms (WT-10: 6)

### A3: Pitch Asymmetry with Region 3 Gate
- **Threshold**: `max(pitch1, pitch2, pitch3) - min(pitch1, pitch2, pitch3) > 2.0°` **AND** `ws >= 8 m/s`
- **Emission**: Per interval
- **Region 3 gate**: Pitch control is active only above 8 m/s; below this, asymmetry is normal
- **Rationale**: Asymmetric pitch angles in Region 3 indicate blade pitch mechanism issues
- **Total**: 26 alarms (WT-04: 4, WT-07: 22)

### A4: Yaw Error High
- **Threshold**: `abs(circ_diff(wd, nacelle_pos)) > 20°`
- **Emission**: Per interval
- **Circular difference**: `circ_diff(a, b) = min(|a-b|, 360-|a-b|)`; e.g., `circ_diff(359, 1) = 2`
- **Rationale**: Nacelle misaligned with wind direction >20° reduces energy capture
- **Total**: 44 alarms (WT-02: 24, WT-09: 14, WT-10: 6)

### A5: Power Deficit
- **Threshold**: `p < 0.85 × expected_power(ws)` for `ws >= 3 m/s`
- **Expected power**: Cubic power curve: `P(ws) = 2000 × ((ws-3)/9)³` for 3 ≤ ws < 12; `P = 2000` for ws ≥ 12; `P = 0` for ws < 3
- **Emission**: Per interval
- **Rationale**: Power below 85% of expected indicates performance degradation
- **Total**: 50 alarms (WT-02: 6, WT-05: 26, WT-08: 18)

### A6: Communication Edge
- **Threshold**: Transition into or out of null data (ws changes from null to non-null or vice versa)
- **Emission**: Per edge only (not per interval)
- **Rationale**: Communication loss/gain events
- **Total**: 14 alarms (WT-06: 10, WT-07: 4)

### A7: Vibration High
- **Threshold**: `vib > 4.5 mm/s`
- **Emission**: Per interval
- **Rationale**: Vibration above 4.5 mm/s indicates mechanical issues
- **Total**: 20 alarms (WT-03: 20)

### A8: Status Transition
- **Threshold**: `st[i] ≠ st[i-1]` excluding transitions involving `nodata` or `curtail`
- **Emission**: Per edge only
- **Rationale**: Status changes (run→stop, run→maintenance, etc.)
- **Total**: 8 alarms (WT-01: 8)

---

## Event Convergence

Raw alarms are merged into **14 events** using gap-based merging and rule-based classification.

### Merging Rules
1. **Gap-based merging**: Alarms of the same `(turbineId, alarmType)` with gaps ≤ 48 hours are merged into one alarm run
2. **Co-occurrence merging**: Alarm runs that overlap in time (different types, same turbine) are merged into one event
3. **Rule-based merging**: Multiple alarm runs that trigger the same rule (R1-R4) are merged into one event
4. **BEN1 merging**: All remaining alarm runs of the same `(turbineId, alarmType)` are merged regardless of gap

### Classification Priority
Events are classified in priority order. First matching rule determines classification:
1. **MN1** (maintenance): Calendar maintenance window exists
2. **XC1** (external_constraint): Curtailment calendar window exists
3. **DQ2** (data_quality): ≥6 consecutive `nodata` intervals
4. **DQ1** (data_quality): Frozen sensor pattern (≥3h constant value while other sensors change)
5. **R1-R4** (confirmed_anomaly): Rule-specific conditions met
6. **BEN1** (dismissed_benign): No rule triggered

---

## Confirmation Rules (R1-R4)

### R1: Gearbox Overheating
- **Trigger**: Gearbox oil temperature residual `> +8°C` for ≥12 consecutive valid intervals
- **Residual**: `gb_oil_t - baseline fitted mean`, where the mean comes from the per-turbine baseline fit
- **Guards**:
  - **Fleet heatwave guard**: Exclude if >50% of fleet has `gb_oil_t > 65°C` (ambient-driven, not equipment fault)
  - **Temp-frozen guard**: Exclude if `gb_oil_t` is constant for ≥3h (sensor stuck)
- **Result**: Confirmed anomaly with evidence of sustained overheating
- **Event**: WT-03 (gearbox fault D18-D30)

### R2: Pitch Asymmetry with Motor Current
- **Trigger**: Pitch asymmetry `> 2.5°` for ≥6 valid intervals with `ws >= 4 m/s`
- **Additional evidence**: Deviating blade's `pmc > 1.5 × sibling_avg(pmc)`
- **Pitch-frozen guard**: Exclude if pitch angles are constant for ≥3h (encoder stuck)
- **Run requirement**: ≥4 qualifying runs in 14 days
- **Result**: Confirmed anomaly with evidence of blade pitch mechanism issue
- **Event**: WT-07 (blade 2 pitch sticking D15-D28)

### R3: Yaw Bias with Sign Consistency
- **Trigger**: `abs(mean(circ_diff(wd, nacelle_pos))) > 10°` with sign consistency ≥80%
- **Run requirement**: Run length ≥6 intervals; ≥3 runs in 30 days
- **Vane-frozen guard**: Exclude if `wd` is constant for ≥3h while `nacelle_pos` changes (vane stuck, not yaw fault)
- **Result**: Confirmed anomaly with evidence of yaw system performance deviation
- **Note**: SCADA alone cannot distinguish vane-mount offset from encoder offset; work order prescribes laser alignment
- **Event**: WT-09 (yaw bias D5-D27)

### R4: Region 2 Power Deficit
- **Trigger**: Region 2 power residual `< -10%` for ≥12 valid intervals
- **Region 2**: `3 ≤ ws < 12 m/s` (below rated, above cut-in)
- **Guards**:
  - **Cap-signature guard**: Exclude if power is pinned at a fixed percentage (curtailment signature)
  - **Icing guard**: Exclude if `amb_t < 2°C` (icing reduces aerodynamic performance)
  - **Anemo-frozen guard**: Exclude if `ws` is constant for ≥3h (anemometer stuck)
- **Result**: Confirmed anomaly with evidence of power curve degradation
- **Event**: WT-05 (power deficit D8-D30)

---

## Data Quality Rules (DQ1-DQ2)

### DQ1: Frozen Sensor
- **Trigger**: Sensor value constant for ≥3h (18 intervals) while other related sensors change
- **Examples**:
  - Frozen vane: `wd` constant while `nacelle_pos` changes
  - Frozen anemometer: `ws` constant while `p` changes
- **Result**: Data quality issue; equipment likely normal
- **Events**: WT-02 (frozen vane D9 06:00-15:00)

### DQ2: Communication Gap
- **Trigger**: ≥6 consecutive intervals with `st="nodata"` or all fields null
- **Result**: Data quality issue; no inference possible during gap
- **Event**: WT-06 (comm gaps D17 02:00-14:00, 72 intervals total)

---

## External Constraint Rule (XC1)

### XC1: Curtailment
- **Trigger**: `st="curtail"` for ≥6 intervals OR power pinned at fixed percentage (cap signature)
- **Cap signature**: Power is a fixed percentage of expected (e.g., 60%) despite varying wind
- **Result**: External constraint (grid curtailment); not equipment fault
- **Event**: WT-08 (curtailment D13 13:00-16:00, 60% cap)

---

## Maintenance Rule (MN1)

### MN1: Calendar Maintenance
- **Trigger**: Alarms overlap with calendar maintenance window
- **Result**: Maintenance event; alarms suppressed during planned work
- **Event**: WT-01 (maintenance D20 08:00-D21 17:00)

---

## Dismissed Benign Rule (BEN1)

### BEN1: No Rule Triggered
- **Trigger**: Merged alarm group with no R1-R4, DQ1, DQ2, XC1, or MN1 match
- **Result**: Dismissed as benign; likely sensor noise, brief operational transient, or normal variation
- **Events**:
  - WT-02 A5×6 (brief power blip after frozen vane)
  - WT-04 A1×6 (gearbox temp blip, no sustained pattern)
  - WT-04 A3×4 (pitch asymmetry blip, no motor current evidence)
  - WT-07 A6×4 (minor comm blips, not significant gaps)
  - WT-10 A2×6 (gen temp blip, no sustained pattern)
  - WT-10 A4×6 (yaw error blip, no sign consistency)

---

## Event Summary

| Event ID | Turbine | Classification | Alarm Types | Alarm Count | Rule |
|----------|---------|----------------|-------------|-------------|------|
| EVT-01 | WT-01 | maintenance | A8 | 8 | MN1 |
| EVT-02 | WT-02 | data_quality | A4 | 24 | DQ1 |
| EVT-03 | WT-02 | dismissed_benign | A5 | 6 | BEN1 |
| EVT-04 | WT-03 | confirmed_anomaly | A1, A7 | 64 | R1 |
| EVT-05 | WT-04 | dismissed_benign | A1 | 6 | BEN1 |
| EVT-06 | WT-04 | dismissed_benign | A3 | 4 | BEN1 |
| EVT-07 | WT-05 | confirmed_anomaly | A5 | 26 | R4 |
| EVT-08 | WT-06 | data_quality | A6 | 10 | DQ2 |
| EVT-09 | WT-07 | confirmed_anomaly | A3 | 22 | R2 |
| EVT-10 | WT-07 | dismissed_benign | A6 | 4 | BEN1 |
| EVT-11 | WT-08 | external_constraint | A5 | 18 | XC1 |
| EVT-12 | WT-09 | confirmed_anomaly | A4 | 14 | R3 |
| EVT-13 | WT-10 | dismissed_benign | A2 | 6 | BEN1 |
| EVT-14 | WT-10 | dismissed_benign | A4 | 6 | BEN1 |

**Histogram**:
- confirmed_anomaly: 4 (WT-03, WT-05, WT-07, WT-09)
- data_quality: 2 (WT-02, WT-06)
- external_constraint: 1 (WT-08)
- maintenance: 1 (WT-01)
- dismissed_benign: 6 (WT-02, WT-04×2, WT-07, WT-10×2)

**Total**: 14 events, 218 alarms

---

## Guard Summary

| Guard | Purpose | Excludes |
|-------|---------|----------|
| Fleet heatwave | Ambient-driven high temps | >50% fleet with high oil temp |
| Temp-frozen | Sensor stuck | Constant temp for ≥3h |
| Pitch-frozen | Encoder stuck | Constant pitch for ≥3h |
| Vane-frozen | Vane stuck | Constant wd while nacelle moves |
| Anemo-frozen | Anemometer stuck | Constant ws for ≥3h |
| Cap-signature | Curtailment | Power at fixed % of expected |
| Icing | Icing conditions | amb_t < 2°C |

---

## Test Coverage

- **T1**: 218 alarms → 14 events → 4 confirmed; histogram 4/2/1/1/6
- **T2**: WT-03 confirmed (R1); WT-04 not confirmed despite A1 hits (benign blip)
- **T3**: WT-07 confirmed (R2); frozen-pitch mutation not confirmed
- **T4**: WT-09 confirmed (R3); WT-02 frozen vane not confirmed; WT-10 turbulence not confirmed
- **T5**: WT-05 confirmed (R4); WT-08 not confirmed even when curtailment status mutated to `run`
- **T6**: WT-06 zero rule triggers on 72 missing intervals
- **T7**: WT-01 maintenance suppressed; lost energy bucketed correctly
- **T8**: `circ_diff(359, 1) === 2`; baseline fit set excludes anomaly windows

---

## Determinism

All rules are deterministic. No randomness, no LLM, no probabilities. Given the same SCADA data, the same 218 alarms and 14 events are produced every time.

---

## No Accuracy Claims

This rule engine is a demo. It does not claim accuracy, precision, recall, or F1 score. The rules are illustrative of explainable alarm convergence, not a production ML model. Real deployments require per-farm calibration, fault labels, and validation against historical data.
