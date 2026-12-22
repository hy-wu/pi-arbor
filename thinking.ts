// Mirror Pi's getSupportedThinkingLevels for models that aren't active.
export function supportedLevels(model?: {
  reasoning?: boolean;
  thinkingLevelMap?: Record<string, unknown>;
}) {
  if (!model) return [];
  if (!model.reasoning) return ["off"];
  return ["off", "minimal", "low", "medium", "high", "xhigh", "max"].filter(
    (level) => {
      const mapped = model.thinkingLevelMap?.[level];
      return mapped !== null &&
        (mapped !== undefined || (level !== "xhigh" && level !== "max"));
    },
  );
}
