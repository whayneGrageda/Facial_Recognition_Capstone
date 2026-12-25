import { describe, expect, it } from '@jest/globals';
import { AttendanceInsightsService } from '../../services/aiInsightsService.js';

describe('AttendanceInsightsService (deterministic)', () => {
  it('produces evidence-based insights from statistics', async () => {
    const result = await AttendanceInsightsService.generateAttendanceInsights(
      { Normal: 8, Abnormal: 2, Dangerous: 1 },
      [
        { status: 'Dangerous', statement: 'No time-out recorded', user_type: 'college' },
        { status: 'Abnormal', statement: 'Rapid multiple entries', user_type: 'shs' },
      ],
      { start: '2026-01-01', end: '2026-01-31' }
    );

    expect(result.summary).toContain('11 attendance records');
    expect(result.keyFindings.length).toBeGreaterThanOrEqual(5);
    expect(result.recommendations.length).toBeGreaterThan(0);
    expect(result.riskLevel).toBe('high');
  });

  it('handles an empty dataset without dividing by zero', async () => {
    const result = await AttendanceInsightsService.generateAttendanceInsights(
      { Normal: 0, Abnormal: 0, Dangerous: 0 },
      []
    );

    expect(result.riskLevel).toBe('low');
    expect(result.keyFindings).toHaveLength(1);
  });

  it('summarizes recent anomalies deterministically', async () => {
    const summary = await AttendanceInsightsService.generateQuickSummary([
      { type: 'Dangerous', description: 'Missing time-out' },
    ]);
    expect(summary).toContain('1 recent anomalies');
  });
});
