export interface BotAccessStatus {
  agent: string;
  role: string;
  status: 'allowed' | 'restricted' | 'blocked';
  rule: string;
  matchedScope: string;
}

export interface RobotsSummary {
  present: boolean;
  allowedCount: number;
  restrictedCount: number;
  blockedCount: number;
  bots: BotAccessStatus[];
}

export interface JsonLdSummary {
  totalBlocks: number;
  parseErrors: number;
  productCount: number;
  organizationCount: number;
  hasOfferPrice: boolean;
  hasGtinOrSku: boolean;
  hasReturnPolicy: boolean;
  hasShippingDetails: boolean;
  hasAggregateRating: boolean;
}

export interface CatalogItemAudit {
  handle: string;
  title: string;
  vendor: string;
  productType: string;
  variantCount: number;
  price: string | null;
  descriptionChars: number;
  detectedMaterials: string[];
  detectedUseCases: string[];
  missingBarcodeVariants: number;
  missingWeightVariants: number;
  missingFields: string[];
  completenessPct: number;
  productUrl: string;
  suggestedAgenticSummary: string;
}

export interface CatalogAudit {
  isShopifyProductsJson: boolean;
  sampledProducts: number;
  summary: {
    thinDescriptions: number;
    missingType: number;
    missingBarcode: number;
    missingWeight: number;
    missingSku: number;
    averageAttributeScore: number;
  };
  items: CatalogItemAudit[];
  csv: string;
}

export interface ScoreBreakdownItem {
  key: string;
  label: string;
  score: number;
  max: number;
}

export interface PrioritizedFix {
  severity: 'critical' | 'high' | 'medium';
  title: string;
  detail: string;
}

export interface EvidenceTaxonomy {
  verifiedFacts: string[];
  contradictions: string[];
  humanPolicyFallbacks: string[];
  missingFields: string[];
  summary: {
    verifiedCount: number;
    contradictionCount: number;
    fallbackCount: number;
    missingCount: number;
  };
}

export interface StoreAuditReport {
  domain: string;
  origin: string;
  auditedAt: string;
  durationMs: number;
  platform: 'Shopify' | 'Custom / Non-Shopify';
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  breakdown: ScoreBreakdownItem[];
  robots: RobotsSummary;
  jsonLd: JsonLdSummary;
  catalog: CatalogAudit;
  discovery: {
    sitemapPresent: boolean;
    llmsTxtPresent: boolean;
    ucpPresent: boolean;
    mcpPresent: boolean;
  };
  htmlSignals: {
    isShopify: boolean;
    hasCanonical: boolean;
    hasMetaDescription: boolean;
    hasPolicyLinks: boolean;
    sampleProductUrlsAudited: string[];
  };
  parity?: {
    checkedProducts: number;
    soldOutInStockMismatches: number;
    priceMismatches: number;
    duplicateProductSchemaPages?: number;
    notes: string[];
  };
  contradictionPenalty?: number;
  evidenceTaxonomy?: EvidenceTaxonomy;
  fetchStatus?: number;
  wafBlocked?: boolean;
  wafNote?: string;
  patchType?: 'shopify_liquid' | 'html_jsonld';
  prioritizedFixes: PrioritizedFix[];
  liquidSchemaPatch: string;
}
