/**
 * Design Tokens — TeleCRM Campaign Intelligence
 * Single source of truth for midnight-navy surfaces, typography, semantic status mapping,
 * spacing, and standardized badge/pill styling.
 */

import React from 'react';

export const TOKENS = {
  colors: {
    surface: {
      page: '#070B14',
      nav: '#0A0F1C',
      card: '#0F1523',
      secondary: '#131B2E',
      inset: '#0B101D',
      elevated: '#182238',
      border: 'rgba(148, 163, 184, 0.14)',
      borderSubtle: 'rgba(148, 163, 184, 0.08)',
      borderStrong: 'rgba(148, 163, 184, 0.24)',
    },
    text: {
      primary: '#F1F5F9',
      secondary: '#9BA7BC',
      muted: '#718099',
      disabled: '#4B566B',
    },
    accent: {
      DEFAULT: '#5B8DEF',
      indigo: '#7C83FD',
      hover: '#4C7EE6',
      subtle: 'rgba(91, 141, 239, 0.10)',
      border: 'rgba(91, 141, 239, 0.30)',
    },
    semantic: {
      positive: {
        color: '#34D399',
        bg: 'rgba(52, 211, 153, 0.10)',
        border: 'rgba(52, 211, 153, 0.28)',
        borderSubtle: 'rgba(52, 211, 153, 0.16)',
      },
      neutral: {
        color: '#60A5FA',
        bg: 'rgba(96, 165, 250, 0.10)',
        border: 'rgba(96, 165, 250, 0.28)',
        borderSubtle: 'rgba(96, 165, 250, 0.16)',
      },
      info: {
        color: '#60A5FA',
        bg: 'rgba(96, 165, 250, 0.10)',
        border: 'rgba(96, 165, 250, 0.28)',
        borderSubtle: 'rgba(96, 165, 250, 0.16)',
      },
      warning: {
        color: '#F0B44C',
        bg: 'rgba(240, 180, 76, 0.10)',
        border: 'rgba(240, 180, 76, 0.30)',
        borderSubtle: 'rgba(240, 180, 76, 0.16)',
      },
      negative: {
        color: '#F16D6D',
        bg: 'rgba(241, 109, 109, 0.10)',
        border: 'rgba(241, 109, 109, 0.30)',
        borderSubtle: 'rgba(241, 109, 109, 0.16)',
      },
      muted: {
        color: '#94A3B8',
        bg: 'rgba(148, 163, 184, 0.08)',
        border: 'rgba(148, 163, 184, 0.22)',
        borderSubtle: 'rgba(148, 163, 184, 0.12)',
      },
    },
  },
  typography: {
    fontSans: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontMono: "'JetBrains Mono', 'SFMono-Regular', Consolas, 'Liberation Mono', monospace",
  },
  spacing: {
    unit: 8,
  },
} as const;

export type SemanticType = 'positive' | 'neutral' | 'info' | 'warning' | 'negative' | 'muted';

/**
 * Distinct refined chart colors per canonical CRM status for strong visual differentiation
 * in donuts, stacked area charts, and bar visualizations.
 */
export const STATUS_CHART_COLORS: Record<string, string> = {
  'Won': '#34D399',
  'Presentation Done': '#2DD4BF',
  'Presentation Scheduled': '#5B8DEF',
  'Fresh Leads': '#7C83FD',
  'Fresh': '#7C83FD',
  'Call Back Later': '#60A5FA',
  'Future Prospect': '#A78BFA',
  'Fee Pending': '#F0B44C',
  'Call Not Picked': '#D99B52',
  'Lost': '#F16D6D',
  'Not Interested': '#E05260',
  'Wrong Number': '#64748B',
};

/**
 * Maps any CRM lead status, audit badge, or workflow state to its semantic category.
 */
export function getStatusSemanticType(status: string): SemanticType {
  const s = (status || '').trim().toLowerCase();

  // Positive / Success / Verified
  if (
    s === 'won' ||
    s === 'presentation done' ||
    s === 'done' ||
    s === 'complete' ||
    s === 'success' ||
    s === 'verified' ||
    s === 'audit verified' ||
    s === 'matched' ||
    s === '100% invariant' ||
    s === 'live telecrm' ||
    s === 'active' ||
    s === 'sent' ||
    s === 'delivered'
  ) {
    return 'positive';
  }

  // Warning / Needs Follow-up / Pending Payment / Partial
  if (
    s === 'fee pending' ||
    s === 'fee pend.' ||
    s === 'call not picked' ||
    s === 'no pick' ||
    s === 'partial sync' ||
    s === 'partial' ||
    s === 'audit warning' ||
    s === 'suspended' ||
    s === 'unknown'
  ) {
    return 'warning';
  }

  // Negative / Error / Disqualified
  if (
    s === 'lost' ||
    s === 'not interested' ||
    s === 'not int.' ||
    s === 'failed' ||
    s === 'sync failed' ||
    s === 'discrepancy' ||
    s === 'audit failed' ||
    s === 'rejected'
  ) {
    return 'negative';
  }

  // Info / Active pipeline / In-progress
  if (
    s === 'presentation scheduled' ||
    s === 'scheduled' ||
    s === 'fresh leads' ||
    s === 'fresh' ||
    s === 'call back later' ||
    s === 'callback' ||
    s === 'future prospect' ||
    s === 'prospect' ||
    s === 'syncing' ||
    s === 'live' ||
    s === 'primary matrix' ||
    s === 'pending'
  ) {
    return 'neutral';
  }

  return 'muted';
}

/**
 * Get semantic or chart color hex value for a given status or semantic type.
 */
export function getStatusColor(statusOrType: string): string {
  if (statusOrType in TOKENS.colors.semantic) {
    return TOKENS.colors.semantic[statusOrType as SemanticType].color;
  }
  const exact = STATUS_CHART_COLORS[statusOrType];
  if (exact) return exact;
  const type = getStatusSemanticType(statusOrType);
  return TOKENS.colors.semantic[type].color;
}

/**
 * Standardized Pill styles conforming to:
 * - 5px radius
 * - 1px border in semantic color at ~28-30% opacity
 * - text in full semantic color
 * - background in semantic color at ~10% opacity
 */
export function getPillStyle(typeOrStatus: SemanticType | string): React.CSSProperties {
  const type: SemanticType =
    typeOrStatus in TOKENS.colors.semantic
      ? (typeOrStatus as SemanticType)
      : getStatusSemanticType(typeOrStatus);
  const semantic = TOKENS.colors.semantic[type];

  return {
    backgroundColor: semantic.bg,
    borderColor: semantic.border,
    color: semantic.color,
  };
}

/**
 * Common class string for the standardized pill badge.
 */
export const PILL_BASE_CLASSES =
  'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] text-[10.5px] font-medium border tracking-[0.02em] leading-tight select-none whitespace-nowrap';
