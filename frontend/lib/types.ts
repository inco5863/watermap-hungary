export type Status = 'unverified' | 'in_review' | 'field_check' | 'verified' | 'rejected';
export type PhotoKind = 'landscape' | 'vegetation' | 'soil';
export type Answers = Record<string, string | string[]>;
export type Scene = { soil?: string; water?: string; plants?: string; shells?: boolean; waterline?: boolean; rain?: boolean; close?: boolean };

export type Question = {
  id: string; text: string; help: string; multiple?: boolean;
  when?: { revisit: true } | { question: string; in: string[] } | { question: string; not_in: string[] };
  options: Record<string, { label: string; scene: Scene }>;
};
export type Config = {
  statuses: Record<Status, string>;
  categories: Record<string, { label: string; help: string }>;
  questions: Question[];
  photo_kinds: Record<PhotoKind, { label: string; help: string; scene: Scene }>;
  habitats: Record<string, string>;
  conditions: Record<string, string>;
  ai_modules: Record<string, { label: string; cloud: boolean; about: string }>;
  cloud_ai: boolean;
  controller: { name: string; contact: string };
};

export type MapObservation = {
  id: number; site_id: number; site_code: string; lat: number; lng: number; status: Status; sensitive: boolean;
  category: string; observed_at: string; water: string | null; memory: string | null;
};
export type Photo = { id: number; kind: PhotoKind; taken_at: string };
export type SiteObservation = MapObservation & {
  created_at: string; accuracy: number | null; reported_category: string; answers: Answers; open: boolean; decided_at: string | null;
  habitat: string | null; condition: string | null; description: string; observer: string | null;
  reasoning: string | null; hydrology: string | null; ecology: string | null; photos: Photo[]; hidden_photos: number;
};
export type Site = { id: number; code: string; observations: SiteObservation[] };

export type User = { id: number; name: string; organization: string; role: 'expert' | 'moderator' | 'admin' };
export type QueueItem = { id: number; site_code: string; created_at: string; lat: number | null; lng: number | null; water: string | null; observed_at: string; category: string; description: string; status: Status; sensitive: boolean; hidden: boolean; photo_count: number };
export type Queue = { items: QueueItem[]; counts: Partial<Record<Status, number>>; limit: number };
export type ReviewPhoto = Photo & { place_source: 'device' | 'observation'; hidden: boolean; lat: number | null; lng: number | null; sha256: string };
export type Reviewed = {
  id: number; site_id: number; site_code: string; created_at: string; observed_at: string; lat: number | null; lng: number | null; accuracy: number | null;
  category: string; answers: Answers; description: string; observer: string | null; sensitive: boolean; hidden: boolean; withdrawn_at: string | null;
  status: Status; expert_category: string | null; habitat: string | null; condition: string | null; field_task: string | null; photos: ReviewPhoto[];
};
export type Suggestion = { observation_id?: number; title: string; detail: string; uncertainty?: string };
export type Assessment = {
  id: number; module: string; source: 'claude' | 'rules'; created_at: string; error: string | null;
  result: { summary: string; items: Suggestion[]; missing: string[]; limitations: string[]; confidence: 'low' | 'medium' | 'high' } | null;
};
export type Decision = {
  id: number; kind: string; verdict: string; created_at: string; expert_name: string; organization: string; ai_module: string | null; reasoning: string;
  hydrology: string; ecology: string; category: string | null; habitat: string | null; condition: string | null; field_task: string; proposal: string;
};
export type HydrologyRecord = { id: number; title: string; source: string; url: string; measured_on: string | null; note: string; added_by_name: string; created_at: string };
export type ModerationEntry = { id: number; action: string; reason: string; created_at: string; user_name: string; photo_id: number | null };
export type Review = Reviewed & { others: Reviewed[]; assessments: Assessment[]; history: Decision[]; hydrology: HydrologyRecord[]; moderation: ModerationEntry[] };
export type Priority = { items: (Suggestion & { observation_id: number })[]; confidence: 'low' | 'medium' | 'high'; limitations: string[] } | null;
