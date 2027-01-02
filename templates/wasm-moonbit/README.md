# WebAssembly Plugin Template (Experimental)

Starter template for Scena plugins compiled to `.wasm` via MoonBit. WebAssembly plugin execution is reserved for a future Scena release; use JS/TS plugins today.

<details>
<summary>Draft ABI &amp; Build</summary>

- **Opcodes**: `70` (get input), `71` (set output)
- **Build**:
  ```bash
  moon build --target wasm --release
  ```

</details>
