import type { PipelineStage } from '../../lib/merchant-utils';

export interface MerchantRow {
  id: string;
  name: string;
  business_name: string | null;
  contact_person: string | null;
  phone_raw: string | null;
  phone_e164: string | null;
  phone_type: 'business' | 'personal' | 'unknown';
  email: string | null;
  category: string;
  category_confidence: 'verified' | 'estimated' | 'unknown';
  emirate: string;
  city: string | null;
  neighborhood: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  location_verified: boolean;
  website: string | null;
  instagram_handle: string | null;
  tiktok_handle: string | null;
  estimated_daily_orders: number | null;
  existing_provider: string | null;
  cod_required: boolean;
  returns_required: boolean;
  pipeline_stage: PipelineStage;
  priority: 'high' | 'medium' | 'low';
  lead_source: string;
  source_url: string | null;
  verification_status: 'verified' | 'needs_review' | 'unverified' | 'estimated';
  consent_status: 'opted_in' | 'implied_b2b' | 'unknown' | 'opted_out';
  is_suppressed: boolean;
  tags_json: string[];
  notes: string;
  follow_up_date: string | null;
  last_contacted_at: string | null;
  updated_at: string;
  order_count?: number;
  eligible_order_count?: number;
  commission_earned_fils?: number;
  open_tasks_count?: number;
  onboarding_stage?: string | null;
}

export interface BiSummaryResponse {
  kpis: {
    totalMerchants: number;
    newLeads?: number;
    inProgress?: number;
    businessLeads: number;
    contacted: number;
    interested: number;
    registered: number;
    active: number;
    suppressed: number;
    conversionRatePct: number;
    totalOrders: number;
    eligibleOrders: number;
    pendingOrders: number;
    cancelledOrders: number;
    returnedOrders: number;
    avgDailyEligibleOrders: number;
    earnedCommissionFils: number;
    paidCommissionFils: number;
    outstandingCommissionFils: number;
    projectedFromAllOrdersFils: number;
    activeRateFils: number;
    activeRuleName: string;
    openTasks: number;
    unreadNotifications: number;
  };
  byEmirate: Array<{ name: string; count: number }>;
  byCategory: Array<{ name: string; count: number }>;
  byStage: Array<{ stage: PipelineStage; count: number }>;
  topMerchants: Array<{
    id: string;
    name: string;
    emirate: string;
    category: string;
    pipeline_stage: PipelineStage;
    total_orders: number;
    eligible_orders: number;
    cod_fils: number;
  }>;
}

export interface NotificationItem {
  id: string;
  trigger_type: string;
  title_ar: string;
  title_en: string;
  message_ar: string;
  message_en: string;
  severity: 'info' | 'success' | 'warning';
  is_read: boolean;
  created_at: string;
  entity_type?: string | null;
  entity_id?: string | null;
  merchant_name?: string | null;
  merchant_phone_e164?: string | null;
  merchant_phone_raw?: string | null;
  merchant_emirate?: string | null;
  merchant_category?: string | null;
  merchant_email?: string | null;
}

export function formatAedNum(fils: number): string {
  return `AED ${(Number(fils || 0) / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
