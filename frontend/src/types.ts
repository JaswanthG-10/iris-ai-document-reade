export interface User {
  id: number;
  name: string;
  email: string;
  created_at: string;
}

export type DocumentStatus =
  | "Uploaded"
  | "Validating"
  | "Extracting"
  | "Chunking"
  | "Embedding"
  | "Indexing"
  | "Ready"
  | "Failed";

export interface ProcessingJob {
  id: number;
  document_id: number;
  stage: string;
  status: "In Progress" | "Completed" | "Failed";
  started_at: string;
  completed_at: string | null;
  error_message: string | null;
}

export interface Document {
  id: number;
  user_id: number;
  original_name?: string;
  display_name: string;
  file_type: string;
  mime_type?: string;
  size_bytes: number;
  content_hash?: string;
  storage_path?: string;
  page_count: number;
  status: DocumentStatus;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  jobs?: ProcessingJob[];
  tags?: string[];
  extracted_text_length?: number;
}

export type SummaryStyle = "Executive" | "Bullet" | "Academic" | "Business" | "One-line";

export interface SummaryFinding {
  finding: string;
  chunk_id: number | null;
  document_id: number | null;
  page_number: number | null;
  supported: boolean;
}

export interface SummaryCitation {
  document_id: number;
  document_name: string;
  chunk_id: number;
  vector_id: string;
  page_number: number | null;
  supporting_excerpt: string;
}

export interface SummaryMetadata {
  model_name: string;
  style: string;
  total_documents: number;
  total_chunks: number;
  chunks_processed: number;
  total_pages: number;
  batches_processed: number;
  reduce_passes: number;
  coverage_ratio: number;
  quality_checks_passed: boolean;
  warnings: string[];
  processing_time_ms: number;
}

export interface DocumentSummaryResponse {
  document_id: number | null;
  document_ids: number[];
  document_title: string;
  executive_summary: string;
  key_findings: SummaryFinding[];
  important_topics: string[];
  important_dates: string[];
  entities: string[];
  conclusions: string;
  citations: SummaryCitation[];
  unsupported_claims: string[];
  metadata: SummaryMetadata;
}

export interface SemanticSearchHit {
  document_id: number;
  document_name: string;
  chunk_id: string;
  page_number: number | null;
  relevance_score: number;
  content: string;
}

export interface SemanticSearchResponse {
  query: string;
  total_hits: number;
  reranked: boolean;
  results: SemanticSearchHit[];
}

export interface HealthStatus {
  status: "healthy" | "degraded" | "unhealthy";
  database: string;
  vector_database: string;
  disk: string;
  embedding_provider: string;
  generation_provider: string;
  ocr: {
    enabled: boolean;
    available: boolean;
    version: string | null;
    reason: string | null;
  };
  config: {
    embedding_model: string;
    gemini_embedding_model: string;
    llm_model: string;
    reranking_enabled: boolean;
    reranking_model: string;
    max_file_size_mb: number;
    max_pdf_pages: number;
  };
}

export interface MessageSource {
  id: number;
  message_id: number;
  document_id: number | null;
  chunk_id: number | null;
  page_number: number | null;
  relevance_score: number | null;
  supporting_excerpt: string;
  document_name?: string;
  chunk_index?: number;
}

export interface Message {
  id: number;
  conversation_id: number;
  role: "user" | "assistant";
  content: string;
  model_name: string | null;
  created_at: string;
  sources?: MessageSource[];
}

export interface Conversation {
  id: number;
  user_id: number;
  title: string;
  created_at: string;
  updated_at: string;
  pinned?: boolean;
}

export interface Collection {
  id: string;
  name: string;
  description: string;
  color: "blue" | "emerald" | "amber" | "slate";
  createdAt: string;
}

export type NavigationTab =
  | "dashboard"
  | "library"
  | "chat"
  | "search"
  | "collections"
  | "settings";
