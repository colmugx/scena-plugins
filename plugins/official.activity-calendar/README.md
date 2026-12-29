# Token Activity Calendar (`official.activity-calendar`)

Official Scena plugin displaying daily consumed token counts in a GitHub-style contribution heatmap on the new-session welcome screen.

- **Display-only**: No hyperlinks and no click navigation.
- **Runtime**: JavaScript (`moejs`), zero runtime dependencies.
- **UI Schema**: `scena_ui:tree@1` Flex layout with Baskit semantic design tokens.
- **Permissions**: `usage.dailyTokens` (read-only aggregated daily token totals).
- **Slot**: `welcome_quickbar/token_heatmap`.

## Rebuild

```bash
bun run build
```
