import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Search, Check, AlertCircle, RefreshCw } from 'lucide-react';
import { Campaign } from '../types/dashboard';

interface CampaignSelectorProps {
  campaigns: Campaign[];
  selectedCampaignId: string;
  onSelectCampaign: (campaignId: string) => void;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}

export const CampaignSelector: React.FC<CampaignSelectorProps> = ({
  campaigns,
  selectedCampaignId,
  onSelectCampaign,
  isLoading = false,
  isError = false,
  onRetry,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setSearchQuery('');
    }
  }, [isOpen]);

  const selectedCampaign = useMemo(() => {
    return (
      campaigns.find(
        (c) =>
          c.telecrm_campaign_id === selectedCampaignId ||
          String(c.id) === selectedCampaignId,
      ) || campaigns[0]
    );
  }, [campaigns, selectedCampaignId]);

  const filteredCampaigns = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return campaigns;
    return campaigns.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        (c.telecrm_campaign_id && c.telecrm_campaign_id.toLowerCase().includes(query)) ||
        (c.platform && c.platform.toLowerCase().includes(query)),
    );
  }, [campaigns, searchQuery]);

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Select campaign. Current: ${selectedCampaign?.name || 'None'}`}
        className={`flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-[8px] border transition-all cursor-pointer text-left w-full sm:w-auto sm:min-w-[260px] sm:max-w-[390px] ${
          isOpen
            ? 'bg-[var(--bg-elevated)] border-[var(--accent-primary)] shadow-[0_0_0_3px_rgba(91,141,239,0.16)]'
            : 'bg-[var(--bg-card)] border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)]'
        }`}
        title={selectedCampaign?.name || 'Select Facebook Campaign'}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="h-5 w-5 rounded-[5px] bg-[#1877F2]/15 border border-[#1877F2]/35 flex items-center justify-center shrink-0">
            <span className="text-[10px] font-bold text-[#60A5FA] select-none leading-none">
              f
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                {isLoading ? 'Loading campaigns…' : selectedCampaign?.name || 'Select campaign'}
              </span>
              {selectedCampaign?.is_new && (
                <span className="text-[8.5px] font-semibold font-mono px-1.5 py-0.5 rounded-[4px] bg-[var(--success-bg)] text-[var(--success)] border border-[var(--success-border)] shrink-0 leading-none">
                  NEW
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--text-muted)] font-mono leading-tight mt-0.5">
              <span className="tabular-nums">{selectedCampaign?.lead_count ?? 0} leads</span>
              <span>·</span>
              <span className="text-[var(--info)]">{selectedCampaign?.platform || 'Facebook'}</span>
              {campaigns.length > 1 && (
                <>
                  <span>·</span>
                  <span>{campaigns.length} total</span>
                </>
              )}
            </div>
          </div>
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150 shrink-0 ${
            isOpen ? 'rotate-180 text-[var(--accent-primary)]' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          className="absolute left-0 mt-1.5 w-[340px] sm:w-[440px] max-w-[calc(100vw-2rem)] rounded-[12px] bg-[var(--bg-card)] border border-[var(--border-strong)] z-50 overflow-hidden flex flex-col tc-scale-in"
          style={{ boxShadow: 'var(--shadow-modal)' }}
        >
          {/* Search Bar */}
          <div className="p-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)]">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)] pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search Facebook campaigns…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="tc-input w-full pl-8 pr-3 py-1.5 text-[12px]"
              />
            </div>
          </div>

          {/* Campaign List */}
          <div className="max-h-[290px] overflow-y-auto p-1.5 space-y-0.5">
            {isLoading ? (
              <div className="p-6 text-center text-[12px] text-[var(--text-muted)] flex items-center justify-center gap-2">
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" />
                <span>Loading campaigns…</span>
              </div>
            ) : isError ? (
              <div className="p-6 text-center text-[12px] text-[var(--danger)] flex flex-col items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4" />
                  <span>Unable to load Facebook campaigns</span>
                </div>
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="tc-btn-secondary px-2.5 py-1 text-[11px] cursor-pointer"
                  >
                    Retry
                  </button>
                )}
              </div>
            ) : filteredCampaigns.length === 0 ? (
              <div className="p-6 text-center text-[12px] text-[var(--text-muted)]">
                No campaigns matching &ldquo;{searchQuery}&rdquo;
              </div>
            ) : (
              filteredCampaigns.map((c) => {
                const isSelected =
                  c.telecrm_campaign_id === selectedCampaignId ||
                  String(c.id) === selectedCampaignId ||
                  c.name === selectedCampaign?.name;

                return (
                  <button
                    key={c.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onSelectCampaign(c.telecrm_campaign_id || String(c.id));
                      setIsOpen(false);
                    }}
                    className={`w-full p-2.5 text-left rounded-[8px] transition flex items-start justify-between gap-2.5 cursor-pointer border ${
                      isSelected
                        ? 'bg-[var(--accent-subtle)] border-[var(--accent-border)]'
                        : 'border-transparent hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[12px] font-medium leading-snug break-words ${
                            isSelected ? 'text-[#8BB3FA]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {c.name}
                        </span>
                        {c.is_new && (
                          <span className="text-[8.5px] font-bold font-mono px-1.5 py-0.5 rounded-[4px] bg-[var(--success-bg)] text-[var(--success)] border border-[var(--success-border)] shrink-0">
                            NEW
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[10.5px] text-[var(--text-muted)] font-mono mt-1 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded-[4px] bg-[var(--bg-elevated)] text-[var(--text-secondary)] tabular-nums">
                          {c.lead_count ?? 0} leads
                        </span>
                        <span>·</span>
                        <span className="text-[var(--info)]">{c.platform || 'Facebook'}</span>
                        {c.earliest_lead_date && (
                          <>
                            <span>·</span>
                            <span>From {c.earliest_lead_date}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {isSelected && (
                      <Check className="h-4 w-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="px-3 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[10.5px] text-[var(--text-muted)] flex items-center justify-between font-mono">
            <span>Discovered from TeleCRM</span>
            <span>
              {campaigns.length} Campaign{campaigns.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
