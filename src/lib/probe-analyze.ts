import { analyzeAnswer } from "./citations";

export function analyzeCitationsSafe(input: {
  answer: string;
  citations?: string[];
  brand: string;
  domain: string;
  competitors: { brand: string; domain: string }[];
}) {
  return analyzeAnswer(input);
}
