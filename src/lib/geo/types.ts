export type Severity = "critical" | "high" | "medium" | "low";

export type Finding = {
  id: string;
  category: string;
  categoryName: string;
  severity: Severity;
  title: string;
  detail: string;
  fix: string;
};

export type CategoryScore = {
  id: string;
  name: string;
  score: number;
  weight: number;
  summary: string;
};

export type PageFacts = {
  title: string;
  description: string;
  canonical: string;
  lang: string;
  h1: string[];
  headings: { level: number; text: string }[];
  wordCount: number;
  textExcerpt: string;
  schemaTypes: string[];
  internalLinks: number;
  externalLinks: number;
  hasFaq: boolean;
  hasAuthor: boolean;
  hasDate: boolean;
  jsRenderedLikely: boolean;
  robotsBlocked: string[];
  robotsAllowed: string[];
  llmsTxtFound: boolean;
  status: number;
  https: boolean;
};

export type AiDiagnosis = {
  summary: string;
  citationReadiness: string;
  priorities: { title: string; detail: string; priority: string }[];
};

export type DiagnosedPage = {
  url: string;
  role: string;
  status: number;
  title: string;
  wordCount: number;
};

export type DiagnosisDrafts = {
  robotsTxt: string;
  sitemapXml: string;
  jsonLd: string;
};

export type DiagnosisDiff = {
  previousId: string | null;
  previousAt: string | null;
  resolved: { id: string; title: string }[];
  remaining: { id: string; title: string }[];
  added: { id: string; title: string }[];
};

export type DiagnosisResult = {
  url: string;
  finalUrl: string;
  fetchedAt: string;
  overallScore: number;
  grade: string;
  categories: CategoryScore[];
  findings: Finding[];
  facts: PageFacts;
  ai: AiDiagnosis | null;
  aiStatus: "disabled" | "ok" | "error";
  aiMessage: string;
  pages?: DiagnosedPage[];
  fixOrder?: { step: number; title: string; items: string[] }[];
  scoreRules?: string[];
  scoreNote?: string;
  indexNotes?: string[];
  drafts?: DiagnosisDrafts;
  diff?: DiagnosisDiff;
  domain?: string;
};
