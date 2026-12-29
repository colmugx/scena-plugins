interface PluginInput {
  workspace?: { active_name: string; count: number };
  storage?: { clicks?: number };
  action?: { id: string };
}

function view(workspaceName: string, clicks: number) {
  return {
    ui: {
      surface: "welcome_quickbar",
      key: "starter_card",
      kind: "scena_ui:tree@1",
      title: "My TS Plugin",
      body: {
        schema: "scena_ui:tree@1",
        id: "community.my-ts-plugin",
        root: {
          type: "card",
          layout: { gap: 10, padding: [12, 16, 12, 16], width: "fill" },
          style: { bg: "raised", border: "line", radius: 12 },
          children: [
            {
              type: "row",
              layout: { justify: "between", align: "center", gap: 8 },
              children: [
                {
                  type: "text",
                  text: `Workspace: ${workspaceName}`,
                  style: { text_role: "label", font_weight: "semibold", fg: "fg" },
                },
                {
                  type: "badge",
                  text: `Clicks: ${clicks}`,
                  tone: "accent",
                },
              ],
            },
            {
              type: "button",
              label: "Increment",
              action_id: "increment",
              style: { button_variant: "primary" },
            },
          ],
        },
      },
    },
    storage_patch: { clicks },
  };
}

export function render(input: PluginInput) {
  return view(input?.workspace?.active_name || "Scratch", Number(input?.storage?.clicks || 0));
}

export function onAction(input: PluginInput) {
  const clicks = Number(input?.storage?.clicks || 0) + (input?.action?.id === "increment" ? 1 : 0);
  return view(input?.workspace?.active_name || "Scratch", clicks);
}
