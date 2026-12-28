// Official Scena built-in plugin: display-only daily token consumption heatmap.
// Pure synchronous ES module compiled once by moejs; emits no actions or links.
export function render(input) {
  const src = input || {};
  const days = Array.isArray(src.days) ? src.days : [];
  const cells = [];
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    if (!d || typeof d.tokens !== "number" || d.tokens <= 0) continue;
    cells.push({ day: d.day, value: d.tokens });
  }
  return {
    ui: {
      surface: "welcome_quickbar",
      key: "token_heatmap",
      kind: "cetas_kit_card:card@1",
      title: src.title || "Token Activity",
      body: {
        schema: "cetas_kit_card:card@1",
        mode: "display",
        id: "token_activity",
        title: src.title || "Token Activity",
        blocks: [
          {
            type: "calendar_heatmap",
            id: "tokens",
            unit: src.unit || "tokens",
            end_day: src.end_day || 0,
            cells: cells
          }
        ]
      }
    }
  };
}
