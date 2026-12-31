# zhibotai-protocol

B 站直播间协议层纯函数库：BLC 帧构建/解包（zlib/brotli 多子包）、WBI 签名、protobuf 解码（SEND_GIFT_V2 / INTERACT_WORD_V2 / ONLINE_RANK_V3）、原始消息归一化成 canonical 事件。

`@zbt/bili-live-protocol` 是协议层唯一真源，供两个消费方按版本引用：

- 客户端仓库 `DreamsTOF/zhibotai` 的 `bili-receiver`（桌面采集）
- 管理端仓库 `DreamsTOF/zhibotai-admin` 的 `admin-worker`（运营采集）

## 引用方式

```json
{ "dependencies": { "@zbt/bili-live-protocol": "github:DreamsTOF/zhibotai-protocol#v0.1.0" } }
```

`dist/`（JS + .d.ts）随仓库提交，消费方安装不需要运行构建脚本（pnpm 12 默认拦截 git 依赖的准备脚本；消费方只需按包名放行 protobufjs 的 `allowBuilds`）；包入口、类型与抓包 fixture 都由 package.json exports 暴露。

## 开发

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
node tools/gates/main.mjs ci
```

- 源码在 `src/`：`protocol.ts` 帧解析、`wbi.ts` 签名、`pb.ts` protobuf 解码、`normalize.ts` canonical 归一、`frames.ts` 认证与心跳帧、`domain/` 自包含事件类型、`shared/json.ts` 无损 JSON 与 uid 工具。
- `.proto` 真源在 `docs/reference/protocol/`，改动后运行 `node tools/codegen/proto-text.mjs` 重新生成 `src/proto-text.ts`；`proto-codegen` 门禁校验真源与生成物逐字一致。
- 抓包样本 `docs/reference/protocol/fixtures/online-rank-v3.sample.hex` 经 `@zbt/bili-live-protocol/fixtures/online-rank-v3.sample.hex` 暴露给消费方测试。

## 发版

版本号在 `package.json`。发版流程：改版本号 → `pnpm check:dist`（重新构建并确认 `dist/` 与源码一致且无未提交差异）→ 提交 → 打同名 tag（如 `v0.1.0`）→ 推送；消费方按 tag 固定引用。

## 许可证

MIT（见 `LICENSES/MIT.txt`、`REUSE.toml`）。
