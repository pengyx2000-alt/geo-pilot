import { analyzeAnswer, type Competitor, type PromptKind } from "./citations";

export function analyzeCitationsSafe(input: {
  answer: string;
  citations?: string[];
  brand: string;
  aliases?: string[];
  domain: string;
  competitors: Competitor[];
  promptKind?: PromptKind;
}) {
  return analyzeAnswer(input);
}
