# Token Activity Calendar (`official.activity-calendar`)

Display-only GitHub-style heatmap showing daily token consumption on Scena's new-session welcome screen (no links, no click navigation).

<details>
<summary>Details &amp; Build</summary>

- **Permissions**: `usage.dailyTokens` (read-only aggregated daily token totals).
- **Slot**: `welcome_quickbar/token_heatmap`.
- **Rebuild**:
  ```bash
  bun run build
  ```

</details>
