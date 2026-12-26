/**
 * Central Export Client Service for TeleCRM Campaign Intelligence.
 * Dispatches export requests with current filter context to /api/export/{reportType}.
 * Handles blob streams, filename parsing, and browser download triggers.
 */

export type ExportFormat = 'pdf' | 'csv' | 'docx' | 'xlsx';

export type ExportReportType =
  | 'overview'
  | 'cohorts'
  | 'historical-snapshot'
  | 'assignees'
  | 'status-changes'
  | 'leads'
  | 'reconciliation'
  | 'sync-monitor'
  | 'current-status'
  | 'organic'
  | 'organic-cohorts'
  | 'organic-leads';

export interface ExportParams {
  reportType: ExportReportType;
  format: ExportFormat;
  campaignId?: string;
  startDate?: string;
  endDate?: string;
  assigneeId?: string;
  assignee?: string;
  currentStatus?: string;
  search?: string;
  cohortDate?: string;
  transitionFrom?: string;
  transitionTo?: string;
  dataOrigin?: string;
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'error';
  title: string;
  message?: string;
}

type ToastListener = (toast: ToastMessage) => void;
const toastListeners: Set<ToastListener> = new Set();

export function subscribeToasts(listener: ToastListener): () => void {
  toastListeners.add(listener);
  return () => {
    toastListeners.delete(listener);
  };
}

export function notifyToast(type: 'info' | 'success' | 'error', title: string, message?: string) {
  const toast: ToastMessage = {
    id: String(Date.now() + Math.random()),
    type,
    title,
    message,
  };
  toastListeners.forEach((fn) => fn(toast));
}

/**
 * Execute file download from backend export API.
 */
export async function downloadExport(params: ExportParams): Promise<string> {
  const query = new URLSearchParams();
  query.set('format', params.format);

  if (params.campaignId) query.set('campaign_id', params.campaignId);
  if (params.startDate) query.set('start_date', params.startDate);
  if (params.endDate) query.set('end_date', params.endDate);
  if (params.assigneeId) query.set('assignee_id', params.assigneeId);
  if (params.assignee) query.set('assignee', params.assignee);
  if (params.currentStatus) query.set('current_status', params.currentStatus);
  if (params.search) query.set('search', params.search);
  if (params.cohortDate) query.set('cohort_date', params.cohortDate);
  if (params.transitionFrom) query.set('transition_from', params.transitionFrom);
  if (params.transitionTo) query.set('transition_to', params.transitionTo);
  if (params.dataOrigin) query.set('data_origin', params.dataOrigin);

  const url = `/api/export/${params.reportType}?${query.toString()}`;

  notifyToast('info', `Preparing ${params.format.toUpperCase()} export...`, 'Fetching authoritative data and rendering document');

  const response = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    headers: {
      Accept: '*/*',
    },
  });

  if (!response.ok) {
    let errorDetail = `Export failed with HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson.detail) errorDetail = errJson.detail;
    } catch {
      const text = await response.text();
      if (text) errorDetail = text;
    }
    notifyToast('error', 'Export Failed', errorDetail);
    throw new Error(errorDetail);
  }

  // Verify response Content-Type is not text/html or application/json before blob creation
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    let errorDetail = `Expected file download but received ${contentType}`;
    try {
      const errJson = await response.json();
      if (errJson.detail) errorDetail = errJson.detail;
    } catch {
      const text = await response.text();
      if (text) errorDetail = text.slice(0, 200);
    }
    notifyToast('error', 'Export Blocked', errorDetail);
    throw new Error(errorDetail);
  }

  // Parse filename from Content-Disposition header (supports standard and RFC 5987 filename*=UTF-8''...)
  const disposition = response.headers.get('content-disposition');
  let filename = `telecrm_${params.reportType}_${params.endDate || 'export'}.${params.format}`;
  if (disposition) {
    const rfcMatch = disposition.match(/filename\*=UTF-8''([^;\n]+)/i);
    if (rfcMatch && rfcMatch[1]) {
      try {
        filename = decodeURIComponent(rfcMatch[1].trim());
      } catch {
        filename = rfcMatch[1].trim();
      }
    } else {
      const standardMatch = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
      if (standardMatch && standardMatch[1]) {
        filename = standardMatch[1].replace(/['"]/g, '').trim();
      }
    }
  }

  const blob = await response.blob();
  const downloadUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = downloadUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();

  setTimeout(() => {
    anchor.remove();
    window.URL.revokeObjectURL(downloadUrl);
  }, 1000);

  notifyToast('success', 'Download Complete', `Downloaded ${filename}`);
  return filename;
}
