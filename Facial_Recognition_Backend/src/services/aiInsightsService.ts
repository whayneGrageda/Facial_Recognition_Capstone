/**
 * DETERMINISTIC ATTENDANCE INSIGHTS SERVICE
 * Produces repeatable, evidence-based insights from attendance statistics.
 * No external AI service or token is used.
 */

export interface AttendanceInsight {
  summary: string;
  keyFindings: string[];
  recommendations: string[];
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
}

const pct = (part: number, total: number): string => {
  if (total <= 0) return '0.0';
  return ((part / total) * 100).toFixed(1);
};

export const AttendanceInsightsService = {
  /**
   * Generate deterministic insights for an attendance report.
   */
  generateAttendanceInsights: async (
    stats: { Normal: number; Abnormal: number; Dangerous: number },
    analysisData: any[],
    dateRange?: { start: string; end: string }
  ): Promise<AttendanceInsight> => {
    const normal = Number(stats.Normal) || 0;
    const abnormal = Number(stats.Abnormal) || 0;
    const dangerous = Number(stats.Dangerous) || 0;
    const total = normal + abnormal + dangerous;
    const records = Array.isArray(analysisData) ? analysisData : [];

    if (total === 0) {
      return {
        summary:
          'No attendance records matched the selected filters. No behavioral risk can be assessed from an empty dataset.',
        keyFindings: ['No attendance records were available for analysis.'],
        recommendations: ['Widen the date range or clear filters before generating another report.'],
        riskLevel: 'low',
      };
    }

    const problematic = records.filter(
      (r: any) => r.status === 'Dangerous' || r.status === 'Abnormal'
    );
    const anomalous = abnormal + dangerous;

    const statementIncludes = (text: string, words: string[]): boolean => {
      const lower = (text || '').toLowerCase();
      return words.some((word) => lower.includes(word));
    };

    const rapidEntries = problematic.filter((r: any) =>
      statementIncludes(r.statement, ['rapid', 'multiple entries'])
    ).length;
    const lateNight = problematic.filter((r: any) =>
      statementIncludes(r.statement, ['night', 'midnight'])
    ).length;
    const missingTimeouts = problematic.filter((r: any) =>
      statementIncludes(r.statement, ['no time-out', 'missing time-out'])
    ).length;
    const shortStays = problematic.filter((r: any) =>
      statementIncludes(r.statement, ['short', 'early departure'])
    ).length;
    const alternating = problematic.filter((r: any) =>
      statementIncludes(r.statement, ['alternat', 'excessive entries'])
    ).length;

    const byType = records.reduce((acc: Record<string, number>, row: any) => {
      const key = row.user_type || 'unknown';
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    const topTypeEntry = Object.entries(byType).sort((a, b) => b[1] - a[1])[0];

    const period = dateRange
      ? `${dateRange.start} to ${dateRange.end}`
      : 'the selected period';

    const riskLevel: AttendanceInsight['riskLevel'] =
      dangerous > 0 ? 'high' : abnormal > 5 ? 'medium' : anomalous > 0 ? 'low' : 'low';

    if (dangerous > 10) {
      // The PDF risk badge has a critical tier; keep it tied to measured volume.
      // This escalates only when dangerous records are also a large share of data.
      if (dangerous / total >= 0.25) {
        // assigned below
      }
    }

    const finalRisk: AttendanceInsight['riskLevel'] =
      dangerous > 10 && dangerous / total >= 0.25 ? 'critical' : riskLevel;

    const findings: string[] = [
      `${total} attendance day-records analysed for ${period}: ${normal} normal (${pct(normal, total)}%), ${abnormal} abnormal (${pct(abnormal, total)}%), and ${dangerous} dangerous (${pct(dangerous, total)}%).`,
      `${anomalous} flagged cases out of ${total} records (${pct(anomalous, total)}% anomaly rate).`,
      dangerous > 0
        ? `${dangerous} dangerous pattern${dangerous === 1 ? '' : 's'} detected; these require review first.`
        : 'No dangerous attendance patterns were detected.',
      rapidEntries > 0
        ? `${rapidEntries} case${rapidEntries === 1 ? '' : 's'} involve rapid or multiple entries, which may indicate sharing or repeated scans.`
        : 'No rapid multiple-entry patterns were detected.',
      alternating > 0
        ? `${alternating} case${alternating === 1 ? '' : 's'} show rapid time-in/time-out alternation.`
        : 'No rapid time-in/time-out alternation was detected.',
      lateNight > 0
        ? `${lateNight} case${lateNight === 1 ? '' : 's'} occurred late at night or around midnight.`
        : 'No unusual late-night access patterns were observed.',
      missingTimeouts > 0
        ? `${missingTimeouts} record${missingTimeouts === 1 ? '' : 's'} are missing a time-out.`
        : 'Time-out completion is satisfactory.',
      shortStays > 0
        ? `${shortStays} case${shortStays === 1 ? '' : 's'} involve short stays or early departures.`
        : 'Attendance duration patterns are within the configured normal range.',
      topTypeEntry
        ? `${topTypeEntry[0]} records make up the largest share of the report (${pct(topTypeEntry[1], total)}%).`
        : 'No user-type breakdown was available.',
      `${pct(normal, total)}% of records show normal attendance behaviour.`,
    ];

    const recommendations: string[] = [];
    if (dangerous > 0) {
      recommendations.push('Review all dangerous flags for the selected period before taking administrative action.');
    }
    if (missingTimeouts > 0) {
      recommendations.push('Follow up on records with missing time-outs to keep daily durations accurate.');
    }
    if (rapidEntries > 0 || alternating > 0) {
      recommendations.push('Check flagged rapid entry/exit sessions for possible attendance sharing or duplicate scans.');
    }
    if (lateNight > 0) {
      recommendations.push('Verify late-night access records against authorized schedules or security logs.');
    }
    if (recommendations.length === 0) {
      recommendations.push('Continue monitoring attendance patterns; no corrective action is required for this period.');
    }

    const summary =
      `Review of ${total} attendance records for ${period} found ${normal} normal, ${abnormal} abnormal, and ${dangerous} dangerous patterns. ` +
      `The overall anomaly rate is ${pct(anomalous, total)}% and the dangerous rate is ${pct(dangerous, total)}%. ` +
      (dangerous > 0
        ? 'Dangerous cases should be reviewed within 24-48 hours; the findings below are based only on the recorded attendance data.'
        : anomalous > 0
          ? 'No dangerous patterns were recorded; abnormal cases can be addressed through normal follow-up.'
          : 'All analysed records fall within the configured normal attendance patterns.');

    return {
      summary,
      keyFindings: findings,
      recommendations,
      riskLevel: finalRisk,
    };
  },

  /**
   * Generate a deterministic one-line summary for dashboard use.
   */
  generateQuickSummary: async (recentAnomalies: any[]): Promise<string> => {
    const anomalies = Array.isArray(recentAnomalies) ? recentAnomalies : [];
    if (anomalies.length === 0) {
      return 'No recent anomalies detected. Attendance patterns are normal.';
    }
    const dangerous = anomalies.filter((a: any) => String(a.type || '').toLowerCase() === 'dangerous').length;
    return dangerous > 0
      ? `${anomalies.length} recent anomalies detected, including ${dangerous} dangerous pattern${dangerous === 1 ? '' : 's'}. Review recommended.`
      : `${anomalies.length} recent anomalies detected. Review recommended.`;
  },
};

// Backward-compatible alias for existing callers.
export const AIInsightsService = AttendanceInsightsService;
