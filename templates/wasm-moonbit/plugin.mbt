///|
/// Minimal MoonBit WebAssembly plugin template for Scena (`fuwabox` WAMR ABI).
///
/// Uses the single narrow import:
///   (import "fuwabox" "host_call" (func (param i32 i32 i32 i32 i32) (result i32)))
/// with opcodes 70 (`OP_PLUGIN_GET_INPUT`) and 71 (`OP_PLUGIN_SET_OUTPUT`).

///|
const OP_PLUGIN_GET_INPUT : Int32 = 70

///|
const OP_PLUGIN_SET_OUTPUT : Int32 = 71

///|
#unsafe_skip_stub_check
#borrow(req, resp)
fn fuwabox_host_call(
  op_id : Int32,
  req : Bytes,
  req_len : Int32,
  resp : FixedArray[Byte],
  resp_cap : Int32,
) -> Int32 = "fuwabox" "host_call"

///|
/// Baskit-style declarative UI ADT for `scena_ui:tree@1`.
enum Node {
  Card(title~ : String, children~ : Array[Node])
  Text(text~ : String, tone~ : String)
  Badge(text~ : String, tone~ : String)
}

///|
fn Node::to_json(self : Node) -> Json {
  match self {
    Card(title~, children~) =>
      Json::object(
        Map::from_array([
          ("type", Json::string("card")),
          ("title", Json::string(title)),
          (
            "layout",
            Json::object(
              Map::from_array([
                ("gap", Json::number(8.0)),
                ("padding", Json::number(12.0)),
              ]),
            ),
          ),
          ("children", Json::array(children.map(fn(c) { c.to_json() }))),
        ]),
      )
    Text(text~, tone~) =>
      Json::object(
        Map::from_array([
          ("type", Json::string("text")),
          ("text", Json::string(text)),
          ("tone", Json::string(tone)),
        ]),
      )
    Badge(text~, tone~) =>
      Json::object(
        Map::from_array([
          ("type", Json::string("badge")),
          ("text", Json::string(text)),
          ("tone", Json::string(tone)),
        ]),
      )
  }
}

///|
fn emit_ui(input_len : Int32) -> Int32 {
  let root = Node::Card(title="Wasm Hello (MoonBit)", children=[
    Node::Text(
      text="Rendered inside fuwabox WAMR (input bytes: " +
        input_len.to_string() +
        ")",
      tone="muted",
    ),
    Node::Badge(text="WASM", tone="success"),
  ])
  let payload = Json::object(
    Map::from_array([
      (
        "ui",
        Json::object(
          Map::from_array([
            ("surface", Json::string("welcome_quickbar")),
            ("key", Json::string("wasm_hello")),
            ("kind", Json::string("scena_ui:tree@1")),
            (
              "body",
              Json::object(
                Map::from_array([
                  ("schema", Json::string("scena_ui:tree@1")),
                  ("root", root.to_json()),
                ]),
              ),
            ),
          ]),
        ),
      ),
    ]),
  ).stringify()
  let out_bytes = @utf8.encode(payload)
  let dummy = FixedArray::make(1, b'\x00')
  fuwabox_host_call(
    OP_PLUGIN_SET_OUTPUT,
    out_bytes,
    out_bytes.length(),
    dummy,
    0,
  )
}

///|
pub fn render() -> Int32 {
  let empty = b""
  let in_buf = FixedArray::make(65536, b'\x00')
  let in_len = fuwabox_host_call(OP_PLUGIN_GET_INPUT, empty, 0, in_buf, 65536)
  let safe_len = if in_len > 0 { in_len } else { 0 }
  emit_ui(safe_len)
}

///|
fn main {
  ignore(render())
}
