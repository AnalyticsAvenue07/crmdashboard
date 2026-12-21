import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Search, Check, Layers, AlertCircle, RefreshCw, Sparkles } from 'lucide-react';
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

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Focus search input when dropdown opens
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 50);
    } else {
      setSearchQuery('');
    }
  }, [isOpen]);

  const selectedCampaign = useMemo(() => {
    return campaigns.find(
      (c) => c.telecrm_campaign_id === selectedCampaignId || String(c.id) === selectedCampaignId
    ) || campaigns[0];
  }, [campaigns, selectedCampaignId]);

  const filteredCampaigns = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return campaigns;
    return campaigns.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        (c.telecrm_campaign_id && c.telecrm_campaign_id.toLowerCase().includes(query)) ||
        (c.platform && c.platform.toLowerCase().includes(query))
    );
  }, [campaigns, searchQuery]);

  return (
    <div className="relative" ref={dropdownRef}>
      <div className="flex flex-col">
        <label className="text-[10px] uppercase tracking-wider font-semibold text-[#8A8F9C] flex items-center gap-1 mb-0.5 select-none">
          <span>Facebook Campaign:</span>
          {campaigns.length > 1 && (
            <span className="text-[9px] px-1 py-0.2 rounded bg-[#1A1E29] text-[#5B8DEF] font-mono">
              {campaigns.length} available
            </span>
          )}
        </label>

        {/* Trigger Button */}
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className={`flex items-center justify-between gap-2 px-2.5 py-1 rounded-[6px] bg-[#12151D] border transition-all cursor-pointer text-left min-w-[280px] max-w-[460px] ${
            isOpen
              ? 'border-[#5B8DEF] ring-1 ring-[#5B8DEF]/30 shadow-lg bg-[#161B26]'
              : 'border-[#242938] hover:border-[#565B68] hover:bg-[#161A24]'
          }`}
          title={selectedCampaign?.name || 'Select Facebook Campaign'}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="h-4 w-4 rounded-[4px] bg-[#1877F2]/20 border border-[#1877F2]/40 flex items-center justify-center shrink-0">
              <span className="text-[9px] font-bold text-[#1877F2] select-none">f</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-[#E8EAED] truncate font-mono">
                  {isLoading ? 'Loading campaigns...' : selectedCampaign?.name || 'Select Campaign'}
                </span>
                {selectedCampaign?.is_new && (
                  <span className="text-[8px] font-bold px-1 rounded bg-[#2dd36f]/20 text-[#2dd36f] border border-[#2dd36f]/30 shrink-0">
                    NEW
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[10px] text-[#8A8F9C] font-mono">
                <span>{selectedCampaign?.lead_count ?? 0} leads</span>
                <span>•</span>
                <span className="text-[#5B8DEF]">{selectedCampaign?.platform || 'Facebook'}</span>
              </div>
            </div>
          </div>
          <ChevronDown
            className={`h-3.5 w-3.5 text-[#8A8F9C] transition-transform duration-200 shrink-0 ${
              isOpen ? 'rotate-180 text-[#5B8DEF]' : ''
            }`}
          />
        </button>
      </div>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute left-0 mt-1.5 w-[380px] sm:w-[440px] max-w-[95vw] rounded-[8px] bg-[#12151D] border border-[#242938] shadow-2xl z-50 overflow-hidden flex flex-col backdrop-blur-md animate-in fade-in zoom-in-95 duration-100">
          {/* Search Bar */}
          <div className="p-2 border-b border-[#242938] bg-[#0E1118]">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8A8F9C]" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search Facebook campaigns..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-[5px] bg-[#1A1E29] border border-[#242938] text-xs text-[#E8EAED] placeholder-[#8A8F9C] focus:outline-none focus:border-[#5B8DEF] focus:ring-1 focus:ring-[#5B8DEF]/30"
              />
            </div>
          </div>

          {/* Campaign List */}
          <div className="max-h-[280px] overflow-y-auto divide-y divide-[#242938]/40 p-1">
            {isLoading ? (
              <div className="p-4 text-center text-xs text-[#8A8F9C] flex items-center justify-center gap-2">
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#5B8DEF]" />
                <span>Campaigns loading...</span>
              </div>
            ) : isError ? (
              <div className="p-4 text-center text-xs text-[#FF6B6B] flex flex-col items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4" />
                  <span>Unable to load Facebook campaigns</span>
                </div>
                {onRetry && (
                  <button
                    onClick={onRetry}
                    className="px-2.5 py-1 text-[11px] rounded bg-[#1A1E29] border border-[#242938] text-[#E8EAED] hover:bg-[#242938]"
                  >
                    Retry
                  </button>
                )}
              </div>
            ) : filteredCampaigns.length === 0 ? (
              <div className="p-4 text-center text-xs text-[#8A8F9C]">
                No Facebook campaigns found matching "{searchQuery}"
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
                    onClick={() => {
                      onSelectCampaign(c.telecrm_campaign_id || String(c.id));
                      setIsOpen(false);
                    }}
                    className={`w-full p-2.5 text-left rounded-[6px] transition flex items-start justify-between gap-2.5 cursor-pointer ${
                      isSelected
                        ? 'bg-[#5B8DEF]/10 border border-[#5B8DEF]/30'
                        : 'hover:bg-[#1A1E29] border border-transparent'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-xs font-mono font-medium leading-snug break-words ${
                            isSelected ? 'text-[#5B8DEF] font-semibold' : 'text-[#E8EAED]'
                          }`}
                        >
                          {c.name}
                        </span>
                        {c.is_new && (
                          <span className="text-[8px] font-bold px-1 rounded bg-[#2dd36f]/20 text-[#2dd36f] border border-[#2dd36f]/30 shrink-0">
                            NEW
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[10px] text-[#8A8F9C] font-mono mt-1 flex-wrap">
                        <span className="px-1.5 py-0.2 rounded bg-[#1A1E29] text-[#E8EAED]">
                          {c.lead_count ?? 0} leads
                        </span>
                        <span>•</span>
                        <span className="text-[#5B8DEF]">{c.platform || 'Facebook'}</span>
                        {c.earliest_lead_date && (
                          <>
                            <span>•</span>
                            <span>Created from {c.earliest_lead_date}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {isSelected && (
                      <Check className="h-4 w-4 text-[#5B8DEF] shrink-0 mt-0.5" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Footer with Campaign Registry Count */}
          <div className="p-2 border-t border-[#242938] bg-[#0E1118] text-[10px] text-[#8A8F9C] flex items-center justify-between font-mono">
            <span>Discovered from TeleCRM</span>
            <span>{campaigns.length} Facebook Campaign{campaigns.length === 1 ? '' : 's'}</span>
          </div>
        </div>
      )}
    </div>
  );
};
