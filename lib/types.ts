export type ResourceKind = 'compute' | 'gpu' | 'storage' | 'cdn' | 'database' | 'cache' | 'function' | 'monitoring' | 'iam' | 'secret';
export type ResourceStatus = 'running' | 'paused' | 'terminated';

export interface Wallet {
  id: number;
  balance: number;
  low_balance_threshold: number;
  auto_paused: boolean;
  updated_at: string;
}

export interface CloudResource {
  id: string;
  name: string;
  kind: ResourceKind;
  region: string;
  size: string;
  hourly_rate: number;
  status: ResourceStatus;
  status_detail: string | null;
  external_id: string | null;
  created_at: string;
}

export interface Transaction {
  id: string;
  type: 'deposit' | 'usage';
  status?: 'pending' | 'completed' | 'rejected';
  amount: number;
  description: string;
  balance_after: number;
  created_at: string;
}

export interface Lesson {
  title: string;
  body: string;
}

export interface Course {
  slug: string;
  title: string;
  description: string;
  level: string;
  icon: string;
  lessons: Lesson[];
}

export interface ExamQuestion {
  id: string;
  course_slug: string;
  position: number;
  question: string;
  options: string[];
  correct_index?: number;
  explanation?: string;
}

export interface Certificate {
  id: string;
  learner_name: string;
  course_slug: string;
  score: number;
  verification_id: string;
  created_at: string;
  local_only?: boolean;
}
