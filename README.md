# 出包魔法师 · Abraca...what?

《出包魔法师》（Abraca...what?）2～5 人原版规则联机 Web 桌游，支持实时房间联机、贝叶斯组合推理 AI 补位/托管、交互式新手教程与八大咒语图鉴，并完整接入 **OpenPlayYard** 统一代理账号登录与纯真人战绩胜率上报。

## 功能特性

- **100% 还原实体原版规则**：36 块咒语石（1～8 号各 N 块）、暗置 4 块秘密石、按人数明置初始咒语石（2 人 12 块 / 3 人 6 块 / 4～5 人 0 块）、手牌对外不可自看、递增连击施法、1 号古代巨龙反噬掷骰、猫头鹰秘密石偷看与 8 分登顶计分。
- **2～5 人联机与智能 AI**：基于 Node.js + Express + `ws` 的权威房间服务端，支持 4 位房间码与邀请链接自动加入、一键 AI 开练、断线重连与超时 AI 托管。
- **OpenPlayYard 统一账号与胜率集成**：开启 `TRUST_PROXY_AUTH=1` 后，自动读取反向代理（Caddy `forward_auth`）注入的 `X-OPY-User-Id`、`X-OPY-Username`、`X-OPY-Nickname`、`X-OPY-Role` 请求头：
  - 基于 `sha256('opy:' + userId)` 确定性派生 `clientId`，支持跨设备/换浏览器无感重连回原座位；
  - 服务端强制同步 OpenPlayYard 账号昵称，前端自动锁定昵称栏并显示账号同步徽标；
  - 对局内外真人玩家头像/名称支持点击查看 OpenPlayYard 各游戏胜率卡片；
  - 仅在纯真人对局（≥2 名真人且全程无 AI 参与/中途托管）结束时，异步上报战绩至 OpenPlayYard 统计服务；
  - 支持在 OpenPlayYard 嵌入式窗口中点击返回按钮关闭当前游戏窗口。

## 快速开始

需要 Node.js 18+：

```bash
npm install
npm start
```

默认监听 `http://127.0.0.1:3011`。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 服务端监听地址 |
| `PORT` | `3011` | 服务端监听端口 |
| `TRUST_PROXY_AUTH` | 未开启 | 设为 `1`（或 `true` / `--trust-proxy-auth`）时信任反向代理注入的 `X-OPY-*` 平台账号头 |
| `OPY_INTERNAL_URL` | `http://127.0.0.1:8080/api/internal/match-result` | 纯真人对局结束后的 OpenPlayYard 内部战绩上报接口 |
| `OPY_DISABLE_REPORT` | 未开启 | 设为 `1` 时禁用对局战绩上报 |

## 运行测试

```bash
npm test
```

## OpenPlayYard 服务器部署

仓库在 `deploy/abraca.service` 提供了配合 OpenPlayYard 与 Caddy `forward_auth` 的 systemd 配置：

```bash
cd /opt/abraca
npm ci --omit=dev
sudo cp deploy/abraca.service /etc/systemd/system/abraca.service
sudo systemctl daemon-reload
sudo systemctl enable --now abraca
```

在 OpenPlayYard 的 Caddyfile 中将 `/abraca/*` 通过 `forward_auth 127.0.0.1:8080`（`/api/auth/verify`）剥离 `/abraca` 前缀后反代至 `127.0.0.1:3011` 即可上线。
