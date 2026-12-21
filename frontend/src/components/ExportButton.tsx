import React, { useState, useRef, useEffect } from 'react';
import { Download, ChevronDown, FileText, FileSpreadsheet, FileCode, Check, AlertCircle, RefreshCw } from 'lucide-react';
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

  // Close menu on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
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

  return (
    <div className={`relative inline-block text-left ${className}`} ref={menuRef}>
      {/* Main Download Trigger Button */}
      <button
        type="button"
        onClick={() => {
          if (status === 'error') {
            // Retry last attempted format or open menu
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
        aria-haspopup="true"
        aria-expanded={isOpen}
        title="Export current filtered data"
        className={`flex items-center gap-1.5 rounded-[6px] font-semibold transition cursor-pointer select-none border focus:outline-none focus:ring-1 focus:ring-[#5B8DEF] ${
          isSmall ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
        } ${
          status === 'error'
            ? 'bg-[#F0655B]/10 border-[#F0655B]/40 text-[#F0655B] hover:bg-[#F0655B]/20'
            : status === 'downloaded'
            ? 'bg-[#3DD68C]/10 border-[#3DD68C]/40 text-[#3DD68C]'
            : isDownloading
            ? 'bg-[#1A1E29] border-[#242938] text-[#8A8F9C] opacity-75 cursor-wait'
            : 'bg-[#12151D] hover:bg-[#1A1E29] border-[#242938] text-[#E8EAED] hover:text-white'
        }`}
      >
        {isDownloading ? (
          <RefreshCw className="h-3 w-3 animate-spin text-[#5B8DEF]" />
        ) : status === 'downloaded' ? (
          <Check className="h-3 w-3 text-[#3DD68C]" />
        ) : status === 'error' ? (
          <AlertCircle className="h-3 w-3 text-[#F0655B]" />
        ) : (
          <Download className="h-3 w-3 text-[#5B8DEF]" />
        )}

        <span>
          {isDownloading
            ? 'Downloading...'
            : status === 'downloaded'
            ? 'Downloaded'
            : status === 'error'
            ? 'Retry Export'
            : label}
        </span>

        {status === 'idle' && (
          <ChevronDown className={`h-3 w-3 text-[#8A8F9C] transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
        )}
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div
          className="absolute right-0 mt-1.5 w-56 rounded-[8px] bg-[#12151D] border border-[#242938] shadow-2xl z-50 overflow-hidden backdrop-blur-md animate-in fade-in zoom-in-95 duration-100"
          role="menu"
          aria-orientation="vertical"
        >
          {/* Header Context Indicator */}
          <div className="px-3 py-2 border-b border-[#242938] bg-[#0B0E14]/80 text-[10px] text-[#8A8F9C]">
            <span className="font-semibold uppercase tracking-wider text-[#5B8DEF] block">Export Current Data</span>
            <span className="truncate block mt-0.5 font-mono text-[#E8EAED]/80">
              {currentStatus ? `Status: ${currentStatus}` : assigneeId ? `Assignee: ${assigneeId}` : 'Current Filter Context'}
            </span>
          </div>

          <div className="p-1 space-y-0.5">
            {availableFormats.includes('pdf') && (
              <button
                type="button"
                onClick={() => handleDownload('pdf')}
                className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs text-[#E8EAED] hover:bg-[#1A1E29] rounded-[4px] transition cursor-pointer text-left group"
                role="menuitem"
              >
                <div className="flex items-center gap-2">
                  <FileText className="h-3.5 w-3.5 text-[#F0655B] group-hover:scale-105 transition" />
                  <span className="font-medium">Download PDF</span>
                </div>
                <span className="text-[9px] font-mono px-1 rounded bg-[#F0655B]/10 text-[#F0655B] border border-[#F0655B]/20">
                  Executive
                </span>
              </button>
            )}

            {availableFormats.includes('csv') && (
              <button
                type="button"
                onClick={() => handleDownload('csv')}
                className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs text-[#E8EAED] hover:bg-[#1A1E29] rounded-[4px] transition cursor-pointer text-left group"
                role="menuitem"
              >
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#3DD68C] group-hover:scale-105 transition" />
                  <span className="font-medium">Download CSV</span>
                </div>
                <span className="text-[9px] font-mono px-1 rounded bg-[#3DD68C]/10 text-[#3DD68C] border border-[#3DD68C]/20">
                  Excel-ready
                </span>
              </button>
            )}

            {availableFormats.includes('docx') && (
              <button
                type="button"
                onClick={() => handleDownload('docx')}
                className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs text-[#E8EAED] hover:bg-[#1A1E29] rounded-[4px] transition cursor-pointer text-left group"
                role="menuitem"
              >
                <div className="flex items-center gap-2">
                  <FileCode className="h-3.5 w-3.5 text-[#5B8DEF] group-hover:scale-105 transition" />
                  <span className="font-medium">Download Word</span>
                </div>
                <span className="text-[9px] font-mono px-1 rounded bg-[#5B8DEF]/10 text-[#5B8DEF] border border-[#5B8DEF]/20">
                  .docx
                </span>
              </button>
            )}

            {availableFormats.includes('xlsx') && (
              <button
                type="button"
                onClick={() => handleDownload('xlsx')}
                className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs text-[#E8EAED] hover:bg-[#1A1E29] rounded-[4px] transition cursor-pointer text-left group"
                role="menuitem"
              >
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#10B981] group-hover:scale-105 transition" />
                  <span className="font-medium">Download Excel</span>
                </div>
                <span className="text-[9px] font-mono px-1 rounded bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/20">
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
