import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { Users, Info, Inbox } from 'lucide-react';
import { LeadSummaryAssigneeResponse } from '../../types/leadSummary';
import { EmptyState, Skeleton } from '../ui/Primitives';

interface LeadSummaryAssigneePanelProps {
  data?: LeadSummaryAssigneeResponse;
  isLoading: boolean;
  onSelectAssignee?: (identifier: string) => void;
}

function fmtAvg(days?: number | null, n = 0) {
  if (days === null || days === undefined || n === 0) {
    return <span className="text-[var(--text-disabled)] font-mono">—</span>;
  }
  return (
    <div className="leading-tight">
      <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
        {days.toFixed(1)}d
      </span>
      <span className="block text-[9.5px] font-mono text-[var(--text-muted)]">n={n}</span>
    </div>
  );
}

export const LeadSummaryAssigneePanel: React.FC<LeadSummaryAssigneePanelProps> = ({
  data,
  isLoading,
  onSelectAssignee,
}) => {
  if (isLoading && !data) {
    return (
      <div className="tc-card p-5 space-y-3">
        <Skeleton className="h-60 w-full rounded-[10px]" />
        <Skeleton className="h-44 w-full rounded-[10px]" />
      </div>
    );
  }

  const rows = data?.assignees ?? [];
  if (rows.length === 0) {
    return (
      <div className="tc-card">
        <EmptyState
          icon={<Inbox className="h-5 w-5" />}
          title="No assignee lifecycle data"
          description="Sync TeleCRM lifecycle records first or adjust your active filters."
        />
      </div>
    );
  }

  const chartData = rows
    .filter((r) => r.n_fresh_to_pres_sched > 0 || r.n_pres_sched_to_done > 0 || r.n_pres_done_to_fee_pending > 0)
    .slice(0, 12)
    .map((r) => ({
      name: r.assignee_name.length > 16 ? `${r.assignee_name.slice(0, 15)}…` : r.assignee_name,
      'Fresh → Sched (d)': r.avg_fresh_to_pres_sched_days ?? null,
      'Sched → Done (d)': r.avg_pres_sched_to_done_days ?? null,
      'Done → Fee (d)': r.avg_pres_done_to_fee_pending_days ?? null,
    }));

  return (
    <div className="space-y-4">
      <div className="tc-card p-4 flex items-start gap-2.5 text-[11.5px] text-[var(--text-secondary)]">
        <Info className="h-4 w-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
        <span>{data?.methodology_note}</span>
      </div>

      {chartData.length > 0 && (
        <div className="tc-card p-5">
          <h3 className="text-[13px] font-semibold text-[var(--text-primary)] mb-4">
            Average Stage Transition Time by Assignee (Days · Verified Pairs Only)
          </h3>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#9BA7BC', fontSize: 11 }}
                  axisLine={{ stroke: 'rgba(148,163,184,0.2)' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#9BA7BC', fontSize: 11 }}
                  axisLine={{ stroke: 'rgba(148,163,184,0.2)' }}
                  tickLine={false}
                  unit="d"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F1523',
                    border: '1px solid rgba(148,163,184,0.24)',
                    borderRadius: 8,
                    fontSize: 12,
                    color: '#F1F5F9',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: '#9BA7BC' }} />
                <Bar dataKey="Fresh → Sched (d)" fill="#5B8DEF" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Sched → Done (d)" fill="#2DD4BF" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Done → Fee (d)" fill="#F0B44C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="tc-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center gap-2">
          <Users className="h-4 w-4 text-[var(--accent-primary)]" />
          <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
            Assignee Lifecycle Efficiency ({rows.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px] min-w-[1100px]">
            <thead className="bg-[var(--bg-nav)] border-b border-[var(--border-default)] text-[10.5px] uppercase tracking-[0.04em] text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Assignee</th>
                <th className="px-3 py-3 text-right">Total</th>
                <th className="px-3 py-3 text-right">Active</th>
                <th className="px-3 py-3 text-right">Won</th>
                <th className="px-3 py-3 text-right">Lost</th>
                <th className="px-3 py-3 text-right">Won %</th>
                <th className="px-3 py-3 text-right">Complete</th>
                <th className="px-3 py-3 text-right">Incomplete / Pend.</th>
                <th className="px-3 py-3 text-right">Fresh → Sched</th>
                <th className="px-3 py-3 text-right">Sched → Done</th>
                <th className="px-3 py-3 text-right">Done → Fee</th>
                <th className="px-3 py-3 text-right">Fee → Won</th>
                <th className="px-3 py-3 text-right">Created → Won</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {rows.map((r) => (
                <tr
                  key={r.assignee_identifier}
                  onClick={() => onSelectAssignee?.(r.assignee_identifier)}
                  className="hover:bg-[var(--bg-secondary)]/70 transition-colors cursor-pointer"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-[var(--text-primary)]">{r.assignee_name}</div>
                    <div className="text-[10px] font-mono text-[var(--text-muted)]">{r.assignee_identifier}</div>
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--text-primary)] font-semibold">
                    {r.total_leads.toLocaleString()}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--info)]">
                    {r.active_leads.toLocaleString()}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--success)]">
                    {r.won_leads}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--danger)]">
                    {r.lost_leads}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--text-primary)]">
                    {r.won_conversion_rate.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--teal)]">
                    {r.complete_timelines.toLocaleString()}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--warning)]">
                    {r.incomplete_or_pending_timelines.toLocaleString()}
                  </td>
                  <td className="px-3 py-3 text-right">{fmtAvg(r.avg_fresh_to_pres_sched_days, r.n_fresh_to_pres_sched)}</td>
                  <td className="px-3 py-3 text-right">{fmtAvg(r.avg_pres_sched_to_done_days, r.n_pres_sched_to_done)}</td>
                  <td className="px-3 py-3 text-right">{fmtAvg(r.avg_pres_done_to_fee_pending_days, r.n_pres_done_to_fee_pending)}</td>
                  <td className="px-3 py-3 text-right">{fmtAvg(r.avg_fee_pending_to_won_days, r.n_fee_pending_to_won)}</td>
                  <td className="px-3 py-3 text-right">{fmtAvg(r.avg_created_to_won_days, r.n_created_to_won)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
