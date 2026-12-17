---
title: 🦀 Anthropic公式のRust SDKを触ってみる
published: 2026-12-18
description: 'Rustの型でLLMの出力を制御'
image: ''
tags: [Rust, Claude, SDK]
category: 'tech'
draft: false
lang: 'ja'
---

# はじめに

Anthropic公式のRust SDKが出たらしい。まだpublic betaではあるが。

::github{repo="anthropics/anthropic-sdk-rust"}

公式ドキュメントは[こちら](https://platform.claude.com/docs/ja/cli-sdks-libraries/sdks/rust)。

いくつか代表的な機能を触ってみて、備忘録も兼ねて書き残そうという趣旨です。

---

# 準備

環境構築やコードの用意はほぼClaude Codeにやってもらった。

```toml
[dependencies]
anthropic = { version = "=0.2.0", features = ["schemars"] }
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }

[dev-dependencies]
schemars = "1.2"
serde = { version = "1", features = ["derive"] }
```

ベータということもあり破壊的変更も多そうなので、バージョンは`0.2.0`で固定。

認証は`ANTHROPIC_API_KEY`を設定するか、[`ant`というCLI](https://platform.claude.com/docs/ja/cli-sdks-libraries/cli/quickstart)で`ant auth login`を実行。

自分はClaudeをProプランで契約しているので、今回の実験用に5ドル分のクレジットを購入した。

---

# ツール呼び出し

公式リポジトリの`examples/tools.rs`をコピーして実行。
「今日パリで傘は必要？」という質問に、天気を返すツールを使って答えてもらうサンプル。

ツールの定義は以下の部分。

```rust
#[derive(serde::Deserialize, schemars::JsonSchema)]
struct Place {
    /// A city, such as Paris
    city: String,
}

fn get_weather(call: &ToolUseBlock) -> ToolResultBlockParam {
    match call.parse_input::<Place>() {
        Ok(place) => call.result(format!("It is 14°C and raining in {}.", place.city)),
        Err(error) => call.error_result(error.to_string()),
    }
}

let weather =
    Tool::for_type::<Place>("get_weather").description("The current weather in a city");
```

`get_weather`はただのRustの関数で、どの都市でも「14°Cで雨」と返してくる。

`weather`がClaudeに渡すツールに相当し、名前と説明、引数の型（`Place`）をまとめたもの。
実際には以下のようなJSONになって送られる。

```json
{
  "name": "get_weather",
  "description": "The current weather in a city",
  "input_schema": {
    "type": "object",
    "properties": {
      "city": { "type": "string", "description": "A city, such as Paris" }
    },
    "required": ["city"]
  }
}
```

`input_schema`の部分が`Place`から生成されたスキーマで、Rust側で定義した型をそのまま渡しているイメージ。
`///`のコメントは`description`になるようです。

実行時の流れはこんな感じ。

1. Claudeが「`get_weather`を`city: "Paris"`で呼んで」と返してくる
1. Rustのプログラムが`parse_input::<Place>()`で引数を`Place`に変換し、関数を実行して結果を送り返す
1. Claudeが結果をもとに回答する

```
Yes, bring an umbrella. It's raining in Paris right now and it's 14°C, so a light jacket would help too.
```

---

# 構造化出力

次は`examples/structured_outputs.rs`。こっちは回答そのものを型で受け取る。

```rust
#[derive(serde::Deserialize, schemars::JsonSchema)]
struct Order {
    product: String,
    quantity: u32,
}

let reply = client.messages().parse::<Order>(params).await?;
let order = reply.parsed_output?;
```

`two bags of green tea, please` という入力が、 `2 x green tea` という出力で返ってきた。

単位のフィールドを足してみる。

```rust
struct Order {
    product: String,
    quantity: u32,
    /// Unit of the quantity, such as bag or box
    unit: Option<String>,
}
```

→ `2 bag x green tea`

同じプロンプトから単位も取れた。

コメントを消すとどうなるのか気になり、3回ずつ試した。

- コメントあり: `2 bag x green tea`
- コメントなし: `2 bags x green tea`

コメントがなくても単位が取れるが、コメントありだと単数形になっていることから察するに、表記をコメント記載の例に寄せてくれるようだ。


## enumで受け取る

値を持つenumもいけるとのことなので試す。

ここからは公式のサンプルではなく、Claudeに書いてもらい、よしなに修正してもらった。

```rust
#[derive(serde::Deserialize, schemars::JsonSchema)]
enum Action {
    /// The customer wants to buy something
    Order { product: String, quantity: u32 },
    /// The customer wants to cancel an order and gave its ID
    Cancel { order_id: String },
    /// Required information is missing or the intent is ambiguous
    Unclear {
        /// A question to ask the customer, in their language
        question: String,
    },
}
```

プロンプトは`Classify this customer message: {input}`だけ。

```
緑茶を2袋ください
  => 注文: 緑茶 x 2
注文番号 A-123 をキャンセルしてください
  => キャンセル: A-123
やっぱりさっきの注文キャンセルで
  => 確認: ご注文のキャンセルを承ります。お手数ですが、キャンセルしたいご注文の注文番号を教えていただけますか？
緑茶ほしいんですけど
  => 確認: 緑茶のご注文ですね。いくつご希望でしょうか？
```

注文番号がないときは、適当にでっち上げずに聞き返してくれた。

「緑茶2袋と、あと注文A-123はキャンセルで」のように複合した入力を渡すと、どっちを先に手続きするか聞かれた。
現状Rust側の型の制約から1つしか選べないので、それはそう。

ということで`Vec<Action>`にする。

```rust
#[derive(serde::Deserialize, schemars::JsonSchema)]
struct Actions {
    /// Every action the customer asks for, in order
    actions: Vec<Action>,
}
```

```
緑茶2袋と、あと注文A-123はキャンセルで
  => 注文: 緑茶 x 2
  => キャンセル: A-123
緑茶2袋と、あとさっきの注文はキャンセルで
  => 注文: 緑茶 x 2
  => 確認: キャンセルをご希望の注文の注文番号を教えていただけますか？
```

両方取れた。2つ目は番号が足りない分だけ聞き返してくれた。少し感動。

なおenumの方はそれぞれ1、2回しか試していないので、再現性は不明。

---

# おわりに

LLMの呼び出し部分が、ファジーな処理を担う関数みたいで面白い。

プログラミング言語のシンタックスでLLMの非決定的な出力をある程度制御できそうな所に可能性を感じた。
