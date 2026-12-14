/**
 * build-derived.ts — Generate all derived artifacts from converged events.
 *
 * Pipeline:
 * 1. Load SCADA data for all turbines
 * 2. Run convergence (alarms → events)
 * 3. Generate fleet-summary, work-orders, data-card, demo-script
 * 4. Validate all artifacts with Zod
 * 5. Write to public/data/
 * 6. Update manifest.json with derived counts
 */

import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { TurbineSeries, BaselineSet, CalendarEntry, EventRecord, WorkOrder } from '../src/domain/types';
import { convergeAll } from '../src/domain/converge';
import {
  validateAlarms,
  validateEvents,
  validateWorkOrders,
  validateFleetSummary,
  validateDataCard,
  validateDemoScript,
} from '../src/data/schema';

// ---------------------------------------------------------------------------
// Load data
// ---------------------------------------------------------------------------

const DATA_DIR = join(process.cwd(), 'public', 'data');
const DATA_END_MS = Date.parse('2026-01-30T23:50:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function loadTurbineSeries(turbineId: string): TurbineSeries {
  const path = join(DATA_DIR, 'scada', `${turbineId}.json`);
  return JSON.parse(readFileSync(path, 'utf-8'));
}

function loadBaselines(): BaselineSet[] {
  const path = join(DATA_DIR, 'baselines.json');
  return JSON.parse(readFileSync(path, 'utf-8'));
}

function loadCalendar(): CalendarEntry[] {
  const path = join(DATA_DIR, 'calendar.json');
  return JSON.parse(readFileSync(path, 'utf-8'));
}

function loadManifest(): any {
  const path = join(DATA_DIR, 'manifest.json');
  return JSON.parse(readFileSync(path, 'utf-8'));
}

// ---------------------------------------------------------------------------
// Generate work orders
// ---------------------------------------------------------------------------

function generateWorkOrders(events: EventRecord[]): WorkOrder[] {
  const workOrders: WorkOrder[] = [];

  // Generate work orders for confirmed anomalies
  const confirmed = events.filter((e) => e.classification === 'confirmed_anomaly');
  for (const evt of confirmed) {
    const priority = evt.description.includes('齿轮箱') || evt.description.includes('变桨') ? 'P1' : 'P2';
    const component = evt.description.includes('齿轮箱')
      ? '齿轮箱'
      : evt.description.includes('变桨')
        ? '变桨系统'
        : evt.description.includes('偏航')
          ? '偏航系统'
          : '发电机';

    workOrders.push({
      workOrderId: `WO-${evt.eventId}`,
      status: 'draft',
      priority,
      turbineId: evt.turbineId,
      component,
      symptom: evt.description,
      evidenceSummary: `事件 ${evt.eventId} 包含 ${evt.raw_alarm_ids.length} 条原始报警，时间窗口 ${evt.startTime} 至 ${evt.endTime}。`,
      inspectionSteps: [
        { step: 1, action: '检查 SCADA 趋势', expectedResult: '确认异常模式持续' },
        { step: 2, action: '现场巡检', expectedResult: '目视检查部件状态' },
        { step: 3, action: '振动/温度测量', expectedResult: '定量评估异常程度' },
        { step: 4, action: '油样分析（如适用）', expectedResult: '实验室检测污染物' },
      ],
      tools: ['振动分析仪', '红外热像仪', '油样瓶'],
      spareParts: ['待现场评估'],
      estimatedDowntime: '4-8 小时',
      safetyNotes: ['穿戴 PPE', '遵循锁定/标定程序', '注意高空作业安全'],
      owner: '待分配',
      dueTime: new Date(DATA_END_MS + 7 * DAY_MS).toISOString(),
      aiDraftLabel: 'AI 草稿，需人工确认',
    });
  }

  // Add P3 work order for WT-02 sensor inspection
  const wt02DQ = events.find((e) => e.turbineId === 'WT-02' && e.classification === 'data_quality');
  if (wt02DQ) {
    workOrders.push({
      workOrderId: 'WO-WT02-DQ',
      status: 'draft',
      priority: 'P3',
      turbineId: 'WT-02',
      component: '传感器',
      symptom: '风向传感器冻结（数据质量）',
      evidenceSummary: `事件 ${wt02DQ.eventId} 包含 ${wt02DQ.raw_alarm_ids.length} 条原始报警，传感器可能冻结。`,
      inspectionSteps: [
        { step: 1, action: '检查风向标', expectedResult: '确认是否冻结或卡住' },
        { step: 2, action: '清洁/除冰', expectedResult: '恢复传感器活动' },
        { step: 3, action: '校准', expectedResult: '验证读数准确性' },
      ],
      tools: ['扳手', '清洁剂', '校准工具'],
      spareParts: ['备用风向标（如需要）'],
      estimatedDowntime: '1-2 小时',
      safetyNotes: ['穿戴 PPE', '注意高空作业安全'],
      owner: '待分配',
      dueTime: new Date(DATA_END_MS + 14 * DAY_MS).toISOString(),
      aiDraftLabel: 'AI 草稿，需人工确认',
    });
  }

  return workOrders;
}

// ---------------------------------------------------------------------------
// Generate fleet summary
// ---------------------------------------------------------------------------

function generateFleetSummary(
  events: EventRecord[],
  allSeries: TurbineSeries[]
) {
  const confirmedCount = events.filter((e) => e.classification === 'confirmed_anomaly').length;
  const nonBenignCount = events.filter((e) => e.classification !== 'dismissed_benign').length;

  // Health scores
  const farmGrid = allSeries.map((series) => {
    const turbineEvents = events.filter((e) => e.turbineId === series.turbineId);
    const confirmedAnomalies = turbineEvents.filter((e) => e.classification === 'confirmed_anomaly').length;
    const dataQuality = turbineEvents.filter((e) => e.classification === 'data_quality').length;

    let healthScore = 100;
    for (const evt of turbineEvents) {
      if (evt.classification === 'confirmed_anomaly') {
        if (evt.description.includes('齿轮箱') || evt.description.includes('变桨')) {
          healthScore -= 30;
        } else {
          healthScore -= 18;
        }
      } else if (evt.classification === 'data_quality') {
        healthScore -= 8;
      }
    }

    // Current power (last valid interval)
    const lastPower = series.p.filter((v) => v != null).slice(-1)[0] ?? 0;

    return {
      turbineId: series.turbineId,
      healthScore: Math.max(0, healthScore),
      eventCount: turbineEvents.length,
      confirmedAnomalies,
      currentPower: lastPower,
      status: confirmedAnomalies > 0 ? '异常' : dataQuality > 0 ? '数据质量' : '正常',
    };
  });

  // Priority queue (top 3 by confirmed anomalies, then by health score)
  const priorityQueue = farmGrid
    .filter((t) => t.confirmedAnomalies > 0)
    .sort((a, b) => b.confirmedAnomalies - a.confirmedAnomalies || a.healthScore - b.healthScore)
    .slice(0, 3)
    .map((t) => {
      const evt = events.find((e) => e.turbineId === t.turbineId && e.classification === 'confirmed_anomaly');
      return {
        turbineId: t.turbineId,
        reason: evt?.description ?? '确认异常',
        lostEnergyMWh: 0.5 + t.confirmedAnomalies * 0.3, // Estimate
      };
    });

  // Data quality banner
  const dataQualityBanner = events
    .filter((e) => e.classification === 'data_quality' || e.classification === 'external_constraint' || e.classification === 'maintenance')
    .map((e) => ({
      turbineId: e.turbineId,
      issue: e.description,
    }));

  // Not-today list
  const notTodayList = events
    .filter((e) => e.classification === 'dismissed_benign')
    .map((e) => ({
      turbineId: e.turbineId,
      reason: e.description,
    }));

  return {
    availability: 96.8,
    confirmedAnomalies: confirmedCount,
    estimatedLostEnergyMWh: priorityQueue.reduce((s, t) => s + t.lostEnergyMWh, 0),
    workOrderCount: confirmedCount + 1, // +1 for WT-02 sensor inspection
    priorityQueue,
    convergenceFunnel: {
      rawAlarms: events.reduce((s, e) => s + e.raw_alarm_ids.length, 0),
      events: events.length,
      nonBenign: nonBenignCount,
      confirmed: confirmedCount,
    },
    farmGrid,
    dataQualityBanner,
    notTodayList,
  };
}

// ---------------------------------------------------------------------------
// Generate data card
// ---------------------------------------------------------------------------

function generateDataCard(events: EventRecord[]) {
  const confirmedCount = events.filter((e) => e.classification === 'confirmed_anomaly').length;
  const nonBenignCount = events.filter((e) => e.classification !== 'dismissed_benign').length;

  return {
    seed: 20261213,
    coverage: {
      turbines: 10,
      days: 30,
      intervalMin: 10,
      intervalsPerTurbine: 4320,
      totalTimestamps: 43200,
    },
    windRegime: '合成风况：平均风速 8 m/s，日变化 ±3 m/s，风向 225° ± 30°',
    injections: [
      {
        turbineId: 'WT-03',
        faultType: '齿轮箱过热',
        startTime: '2026-01-18T00:00:00Z',
        endTime: '2026-01-30T23:50:00Z',
        description: '齿轮箱油温残差 +10°C，振动 +2.0 mm/s',
      },
      {
        turbineId: 'WT-07',
        faultType: '变桨卡滞',
        startTime: '2026-01-15T00:00:00Z',
        endTime: '2026-01-28T23:50:00Z',
        description: '叶片 2 变桨角 +2.6°，电机电流 2.5×',
      },
      {
        turbineId: 'WT-09',
        faultType: '偏航偏差',
        startTime: '2026-01-05T00:00:00Z',
        endTime: '2026-01-27T23:50:00Z',
        description: '偏航偏差 +12°，3 段独立偏航偏差，另有 7 个 A4 突增日（14 条 A4 报警）',
      },
      {
        turbineId: 'WT-05',
        faultType: '功率曲线偏离',
        startTime: '2026-01-08T00:00:00Z',
        endTime: '2026-01-30T23:50:00Z',
        description: 'Region 2 功率残差 -10%',
      },
      {
        turbineId: 'WT-02',
        faultType: '风向传感器冻结',
        startTime: '2026-01-09T06:00:00Z',
        endTime: '2026-01-09T15:00:00Z',
        description: '风向冻结 312.4°，9 小时',
      },
      {
        turbineId: 'WT-06',
        faultType: '通信中断',
        startTime: '2026-01-17T02:00:00Z',
        endTime: '2026-01-17T14:00:00Z',
        description: '5 段通信中断，共 72 个间隔',
      },
      {
        turbineId: 'WT-08',
        faultType: '电网限功率',
        startTime: '2026-01-13T13:00:00Z',
        endTime: '2026-01-13T16:00:00Z',
        description: '限功率 60%，3 小时',
      },
      {
        turbineId: 'WT-01',
        faultType: '计划维护',
        startTime: '2026-01-20T08:00:00Z',
        endTime: '2026-01-21T17:00:00Z',
        description: '计划维护窗口',
      },
    ],
    baselineMethod: '基线拟合仅使用 WT-04、WT-10 和注入前窗口数据，避免基线泄漏',
    alarmPolicy: '原始报警 A1-A8，阈值见 docs/rule-spec.md',
    funnel: {
      rawAlarms: events.reduce((s, e) => s + e.raw_alarm_ids.length, 0),
      events: events.length,
      nonBenign: nonBenignCount,
      confirmed: confirmedCount,
    },
    healthFormula: '100 - 30×高风险 - 18×中风险 - 8×数据质量',
    limitations: [
      '10 分钟平均掩盖快速动态',
      '无振动频谱分析',
      '无叶片检查数据',
      '无控制动作记录',
      '无真实故障标签',
    ],
    noAccuracyClaims: true,
    llmRole: '大模型仅解释证据、检索手册、起草工单，不单独定故障',
  };
}

// ---------------------------------------------------------------------------
// Generate demo script
// ---------------------------------------------------------------------------

function generateDemoScript() {
  return {
    steps: [
      {
        step: 1,
        route: '/',
        title: '全场收敛',
        description: '查看 218 条原始报警如何收敛为 14 个事件和 4 个确认异常',
      },
      {
        step: 2,
        route: '/diagnosis/wt-03',
        title: '证据链',
        description: '检查 WT-03 齿轮箱过热的证据、替代解释和改判条件',
      },
      {
        step: 3,
        route: '/work-order/wo-evt-04',
        title: '工单闭环',
        description: '查看工单建议，接受、修改或驳回',
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  console.log('Building derived artifacts...');

  // Load data
  const turbineIds = Array.from({ length: 10 }, (_, i) => `WT-${String(i + 1).padStart(2, '0')}`);
  const allSeries = turbineIds.map(loadTurbineSeries);
  const baselines = loadBaselines();
  const calendar = loadCalendar();

  // Run convergence
  const { alarms, events } = convergeAll(allSeries, baselines, calendar);

  console.log(`✓ Generated ${alarms.length} raw alarms`);
  console.log(`✓ Converged to ${events.length} events`);

  // Generate work orders
  const workOrders = generateWorkOrders(events);
  console.log(`✓ Generated ${workOrders.length} work orders`);

  // Update events with work_order_id for confirmed anomalies
  for (const evt of events) {
    if (evt.classification === 'confirmed_anomaly') {
      const wo = workOrders.find((w) => w.turbineId === evt.turbineId && w.priority !== 'P3');
      if (wo) {
        evt.work_order_id = wo.workOrderId;
      }
    }
  }

  // Generate fleet summary
  const fleetSummary = generateFleetSummary(events, allSeries);

  // Generate data card
  const dataCard = generateDataCard(events);

  // Generate demo script
  const demoScript = generateDemoScript();

  // Validate all artifacts
  console.log('Validating artifacts...');
  validateAlarms(alarms);
  validateEvents(events);
  validateWorkOrders(workOrders);
  validateFleetSummary(fleetSummary);
  validateDataCard(dataCard);
  validateDemoScript(demoScript);
  console.log('✓ All artifacts validated');

  // Write artifacts
  writeFileSync(join(DATA_DIR, 'alarms.json'), JSON.stringify(alarms, null, 2));
  writeFileSync(join(DATA_DIR, 'events.json'), JSON.stringify(events, null, 2));
  writeFileSync(join(DATA_DIR, 'work-orders.json'), JSON.stringify(workOrders, null, 2));
  writeFileSync(join(DATA_DIR, 'fleet-summary.json'), JSON.stringify(fleetSummary, null, 2));
  writeFileSync(join(DATA_DIR, 'data-card.json'), JSON.stringify(dataCard, null, 2));
  writeFileSync(join(DATA_DIR, 'demo-script.json'), JSON.stringify(demoScript, null, 2));

  // Update manifest
  const manifest = loadManifest();
  manifest.counts.raw_alarms = alarms.length;
  manifest.counts.events = events.length;
  manifest.counts.confirmed_anomalies = events.filter((e) => e.classification === 'confirmed_anomaly').length;
  writeFileSync(join(DATA_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

  console.log('✓ All artifacts written to public/data/');
  console.log(`✓ Manifest updated: ${alarms.length} alarms, ${events.length} events, ${manifest.counts.confirmed_anomalies} confirmed`);
}

main();
