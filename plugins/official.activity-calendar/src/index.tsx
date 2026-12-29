/**
 * official.activity-calendar v2.1.0 (Scena Official Plugin)
 *
 * Display-only GitHub-style daily token consumption heatmap using `scena_ui:tree@1`
 * Flex layout and Baskit semantic tokens. Zero hyperlinks, zero click navigation.
 */

interface DailyTokenEntry {
  day: number;
  tokens: number;
}

interface PluginInput {
  end_day?: number;
  title?: string;
  unit?: string;
  days?: DailyTokenEntry[];
  settings?: {
    show_header?: boolean;
    show_badge?: boolean;
  };
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function render(input: PluginInput) {
  const days = Array.isArray(input?.days) ? input.days : [];
  let total = 0;
  let activeDays = 0;
  const cells: Array<{ day: number; value: number }> = [];
  for (const entry of days) {
    if (entry && entry.day > 0 && entry.tokens > 0) {
      cells.push({ day: entry.day, value: entry.tokens });
      total += entry.tokens;
      activeDays += 1;
    }
  }

  const title = input?.title || "Token Activity";
  const unit = input?.unit || "tokens";
  const showHeader = input?.settings?.show_header !== false;
  const showBadge = input?.settings?.show_badge !== false;

  const children: Array<Record<string, unknown>> = [];
  if (showHeader) {
    const headerChildren: Array<Record<string, unknown>> = [
      {
        type: "text",
        text: title,
        style: { text_role: "label", font_weight: "semibold", fg: "fg", single_line: true },
      },
    ];
    if (showBadge) {
      headerChildren.push({
        type: "row",
        layout: { gap: 8, align: "center" },
        children: [
          {
            type: "text",
            text: `${activeDays}d`,
            style: { text_role: "fine", font_family: "mono", fg: "muted", single_line: true },
          },
          {
            type: "badge",
            text: `${formatCompact(total)} ${unit}`,
            tone: "success",
          },
        ],
      });
    }
    children.push({
      type: "row",
      layout: { justify: "between", align: "center", gap: 8 },
      children: headerChildren,
    });
  }
  children.push({
    type: "heatmap",
    unit,
    end_day: input?.end_day ?? 0,
    cells,
  });

  return {
    ui: {
      surface: "welcome_quickbar",
      key: "token_heatmap",
      kind: "scena_ui:tree@1",
      title,
      body: {
        schema: "scena_ui:tree@1",
        id: "official.activity-calendar",
        title,
        root: {
          type: "card",
          layout: { gap: 10, padding: [12, 16, 12, 16], width: "fill" },
          style: { bg: "raised", border: "line", radius: 12 },
          children,
        },
      },
    },
  };
}
