/**
 * Design Tokens — TeleCRM Campaign Intelligence UI Redesign
 * Single source of truth for surface colors, typography, semantic status mapping,
 * spacing, and standardized badge/pill styling.
 */

import React from 'react';

export const TOKENS = {
  colors: {
    // Base surfaces (near-black, not pure black)
    surface: {
      page: '#0B0E14',
      card: '#12151D',
      inset: '#1A1E29',
      elevated: '#202533',
      border: '#242938',
      borderSubtle: '#1C212E',
    },
    // Text hierarchy (No pure white)
    text: {
      primary: '#E8EAED',
      secondary: '#8A8F9C',
      disabled: '#565B68',
    },
    // Single accent color (Linear/Stripe blue)
    accent: {
      DEFAULT: '#5B8DEF',
      hover: '#4C7FE5',
      subtle: 'rgba(91, 141, 239, 0.08)',
      border: 'rgba(91, 141, 239, 0.30)',
    },
    // Semantic status colors — exactly 3 mapped by meaning
    semantic: {
      positive: {
        color: '#3DD68C',
        bg: 'rgba(61, 214, 140, 0.08)',
        border: 'rgba(61, 214, 140, 0.30)',
        borderSubtle: 'rgba(61, 214, 140, 0.15)',
      },
      neutral: {
        color: '#5B8DEF',
        bg: 'rgba(91, 141, 239, 0.08)',
        border: 'rgba(91, 141, 239, 0.30)',
        borderSubtle: 'rgba(91, 141, 239, 0.15)',
      },
      negative: {
        color: '#F0655B',
        bg: 'rgba(240, 101, 91, 0.08)',
        border: 'rgba(240, 101, 91, 0.30)',
        borderSubtle: 'rgba(240, 101, 91, 0.15)',
      },
      muted: {
        color: '#8A8F9C',
        bg: 'rgba(138, 143, 156, 0.08)',
        border: 'rgba(138, 143, 156, 0.30)',
        borderSubtle: 'rgba(138, 143, 156, 0.15)',
      },
    },
  },
  typography: {
    fontSans: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    fontMono: "'JetBrains Mono', 'IBM Plex Mono', monospace",
  },
  spacing: {
    unit: 8,
  },
} as const;

export type SemanticType = 'positive' | 'neutral' | 'negative' | 'muted';

/**
 * Maps any CRM lead status, audit badge, or workflow state to exactly one of 3 semantic types:
 * - Positive: Won, Presentation Done, Verified, Complete, 100% Invariant
 * - Neutral: Scheduled, Fresh, Callback, Future Prospect, In-progress, Syncing
 * - Negative: Lost, Not Interested, Fee Pending overdue, Call Not Picked, Discrepancy, Failed
 */
export function getStatusSemanticType(status: string): SemanticType {
  const s = status.trim().toLowerCase();

  // Positive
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
    s === 'live telecrm'
  ) {
    return 'positive';
  }

  // Negative / Attention / Disqualified
  if (
    s === 'lost' ||
    s === 'not interested' ||
    s === 'not int.' ||
    s === 'call not picked' ||
    s === 'no pick' ||
    s === 'fee pending' ||
    s === 'fee pend.' ||
    s === 'failed' ||
    s === 'sync failed' ||
    s === 'partial sync' ||
    s === 'discrepancy' ||
    s === 'audit warning' ||
    s === 'audit failed'
  ) {
    return 'negative';
  }

  // Neutral / Progressing / In-progress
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
    s === 'primary matrix'
  ) {
    return 'neutral';
  }

  return 'muted';
}

/**
 * Get semantic color hex value for given status or semantic type
 */
export function getStatusColor(statusOrType: string): string {
  if (statusOrType in TOKENS.colors.semantic) {
    return TOKENS.colors.semantic[statusOrType as SemanticType].color;
  }
  const type = getStatusSemanticType(statusOrType);
  return TOKENS.colors.semantic[type].color;
}

/**
 * Standardized Pill styles conforming strictly to:
 * - 4px radius
 * - 1px border in semantic color at 30% opacity
 * - text in full semantic color
 * - background in semantic color at 8% opacity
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
 * Common class string for the standardized 4px-radius pill badge.
 */
export const PILL_BASE_CLASSES =
  'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] text-[11px] font-medium border tracking-[0.02em] leading-tight select-none';
