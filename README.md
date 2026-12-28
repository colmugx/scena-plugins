# scena-plugins

Official plugin registry for [Scena](https://github.com/colmugx/scena). Plugins are pure-function `moejs` modules described by a Bunraku-aligned `manifest.json`.

```
plugins/<plugin_id>/manifest.json   # plugin_id must equal the directory name
plugins/<plugin_id>/index.js        # entry.js.script_ref
registry.json                       # version + sha256 of every plugin file
```

Install manually: copy a plugin directory to `~/.scena/plugins/<plugin_id>`.

## Submitting

1. Add `plugins/<plugin_id>/` (no reserved prefixes `posoco_ext_`, `scena_`, `cetas_`; declare every slot and permission).
2. Update `registry.json` checksums.
3. `python3 scripts/validate_registry.py` must pass (CI runs it).
