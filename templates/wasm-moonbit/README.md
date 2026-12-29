# MoonBit WebAssembly Plugin Template

Starter template for Scena plugins compiled to `.wasm` via MoonBit (`moon build --target wasm --release`) and executed inside `fuwabox` WAMR.

- **Import**: `(import "fuwabox" "host_call" (func (param i32 i32 i32 i32 i32) (result i32)))`
- **Opcodes**: `70` (`OP_PLUGIN_GET_INPUT`), `71` (`OP_PLUGIN_SET_OUTPUT`)
- **UI**: Baskit-style ADT lowered to `scena_ui:tree@1` JSON.

## Build

```bash
moon build --target wasm --release
```
