import React, { useState, useRef, useEffect } from 'react';
import {
  Download,
  ChevronDown,
  FileText,
  FileSpreadsheet,
  FileCode,
  Check,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { downloadExport, ExportFormat, ExportReportType } from '../services/exportService';

export interface ExportButtonProps {
  reportType: ExportReportType;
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
  label?: string;
  buttonSize?: 'sm' | 'md';
  className?: string;
  availableFormats?: ExportFormat[];
}

export const ExportButton: React.FC<ExportButtonProps> = ({
  reportType,
  campaignId,
  startDate,
  endDate,
  assigneeId,
  assignee,
  currentStatus,
  search,
  cohortDate,
  transitionFrom,
  transitionTo,
  dataOrigin,
  label = 'Download',
  buttonSize = 'sm',
  className = '',
  availableFormats = ['pdf', 'csv', 'docx', 'xlsx'],
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'downloading' | 'downloaded' | 'error'>('idle');
  const [activeFormat, setActiveFormat] = useState<ExportFormat | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleDownload = async (format: ExportFormat) => {
    setIsOpen(false);
    setStatus('downloading');
    setActiveFormat(format);

    try {
      await downloadExport({
        reportType,
        format,
        campaignId,
        startDate,
        endDate,
        assigneeId,
        assignee,
        currentStatus,
        search,
        cohortDate,
        transitionFrom,
        transitionTo,
        dataOrigin,
      });

      setStatus('downloaded');
      setTimeout(() => {
        setStatus('idle');
        setActiveFormat(null);
      }, 2500);
    } catch {
      setStatus('error');
    }
  };

  const isSmall = buttonSize === 'sm';
  const isDownloading = status === 'downloading';
  // Strip trailing triangle indicator from legacy label strings so we render a crisp chevron icon
  const cleanLabel = label.replace(/\s*[▾▼]\s*$/, '');

  return (
    <div className={`relative inline-block text-left ${className}`} ref={menuRef}>
      <button
        type="button"
        onClick={() => {
          if (status === 'error') {
            if (activeFormat) {
              handleDownload(activeFormat);
            } else {
              setIsOpen(!isOpen);
            }
          } else if (!isDownloading) {
            setIsOpen(!isOpen);
          }
        }}
        disabled={isDownloading}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        title="Export current filtered data"
        className={`flex items-center gap-1.5 rounded-[8px] font-medium transition cursor-pointer select-none border whitespace-nowrap ${
          isSmall ? 'px-2.5 py-1.5 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'
        } ${
          status === 'error'
            ? 'bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--danger)] hover:brightness-110'
            : status === 'downloaded'
            ? 'bg-[var(--success-bg)] border-[var(--success-border)] text-[var(--success)]'
            : isDownloading
            ? 'bg-[var(--bg-secondary)] border-[var(--border-default)] text-[var(--text-muted)] cursor-wait'
            : 'bg-[var(--bg-secondary)] hover:bg-[var(--bg-elevated)] border-[var(--border-default)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
        }`}
      >
        {isDownloading ? (
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" />
        ) : status === 'downloaded' ? (
          <Check className="h-3.5 w-3.5 text-[var(--success)]" />
        ) : status === 'error' ? (
          <AlertCircle className="h-3.5 w-3.5 text-[var(--danger)]" />
        ) : (
          <Download className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
        )}

        <span>
          {isDownloading
            ? 'Preparing…'
            : status === 'downloaded'
            ? 'Downloaded'
            : status === 'error'
            ? 'Retry export'
            : cleanLabel}
        </span>

        {status === 'idle' && (
          <ChevronDown
            className={`h-3 w-3 text-[var(--text-muted)] transition-transform duration-150 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        )}
      </button>

      {isOpen && (
        <div
          className="absolute right-0 mt-1.5 w-56 rounded-[12px] bg-[var(--bg-card)] border border-[var(--border-strong)] z-50 overflow-hidden tc-scale-in"
          style={{ boxShadow: 'var(--shadow-modal)' }}
          role="menu"
          aria-orientation="vertical"
        >
          <div className="px-3 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[10.5px]">
            <span className="font-semibold uppercase tracking-[0.04em] text-[var(--accent-primary)] block">
              Export current data
            </span>
            <span className="truncate block mt-0.5 font-mono text-[var(--text-muted)]">
              {currentStatus
                ? `Status: ${currentStatus}`
                : assigneeId
                ? `Assignee: ${assigneeId}`
                : 'Active filter context'}
            </span>
          </div>

          <div className="p-1.5 space-y-0.5">
            {availableFormats.includes('pdf') && (
              <button
                type="button"
                onClick={() => handleDownload('pdf')}
                className="w-full flex items-center justify-between px-2.5 py-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded-[7px] transition cursor-pointer text-left group"
                role="menuitem"
              >
                <div className="flex items-center gap-2">
                  <FileText className="h-3.5 w-3.5 text-[var(--danger)]" />
                  <span className="font-medium">PDF Report</span>
                </div>
                <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded-[4px] bg-[var(--danger-bg)] text-[var(--danger)] border border-[var(--danger-border)]">
                  Executive
                </span>
              </button>
            )}

            {availableFormats.includes('csv') && (
              <button
                type="button"
                onClick={() => handleDownload('csv')}
                className="w-full flex items-center justify-between px-2.5 py-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded-[7px] transition cursor-pointer text-left group"
                role="menuitem"
              >
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--success)]" />
                  <span className="font-medium">CSV Data</span>
                </div>
                <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded-[4px] bg-[var(--success-bg)] text-[var(--success)] border border-[var(--success-border)]">
                  .csv
                </span>
              </button>
            )}

            {availableFormats.includes('docx') && (
              <button
                type="button"
                onClick={() => handleDownload('docx')}
                className="w-full flex items-center justify-between px-2.5 py-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded-[7px] transition cursor-pointer text-left group"
                role="menuitem"
              >
                <div className="flex items-center gap-2">
                  <FileCode className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span className="font-medium">Word Document</span>
                </div>
                <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded-[4px] bg-[var(--accent-subtle)] text-[#8BB3FA] border border-[var(--accent-border)]">
                  .docx
                </span>
              </button>
            )}

            {availableFormats.includes('xlsx') && (
              <button
                type="button"
                onClick={() => handleDownload('xlsx')}
                className="w-full flex items-center justify-between px-2.5 py-2 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded-[7px] transition cursor-pointer text-left group"
                role="menuitem"
              >
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#2DD4BF]" />
                  <span className="font-medium">Excel Workbook</span>
                </div>
                <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded-[4px] bg-[#2DD4BF]/10 text-[#5EEAD4] border border-[#2DD4BF]/30">
                  .xlsx
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
