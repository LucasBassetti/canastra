import { ConvexError } from "convex/values";
import type { RuleError } from "../../engine/types";
import { t } from "../i18n/pt-BR";

type ErrorData = RuleError | { code: string };

export function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) return messageForCode(error.data as ErrorData);
  return t.errors.generic;
}

export function messageForCode(data: ErrorData): string {
  if (data.code === "OPENING_MINIMUM_NOT_MET" && "needed" in data) {
    return t.errors.openingMinimum(data.needed, data.got);
  }
  const messages = t.errors.byCode as Record<string, string>;
  return messages[data.code] ?? t.errors.generic;
}
