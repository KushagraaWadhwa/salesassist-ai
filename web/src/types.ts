export type Citation = {
  document_id: string;
  filename: string;
  page: number;
  chunk_id: string;
  score: number;
  section: string;
};

export type ConflictCue = {
  claim_a: string;
  source_a: { filename: string; page: number };
  claim_b: string;
  source_b: { filename: string; page: number };
};

export type AnswerResult = {
  answer: string;
  abstained: boolean;
  citations: Citation[];
  conflicts: ConflictCue[];
  retrieval: {
    intent: string;
    corrective_passes?: number;
    graph_expansions?: number;
    reranker?: string;
  };
  timings_ms: { retrieval: number; generation: number };
};

export type LibraryDocument = {
  id: string;
  filename: string;
  created_at: string;
  chunks: number;
  pages: number;
};
