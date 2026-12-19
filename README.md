# Element 贴纸包（自动更新）

往 `source-images/` 文件夹放图片，GitHub Actions 会自动把它们打包上传、更新贴纸站点。你不用碰电脑本地的任何东西。

## 日常使用：加贴纸

1. 打开本仓库的 `source-images/` 文件夹。
2. 把图片拖进去（支持 png / jpg / gif / webp，建议正方形、256×256 以上）。
3. 提交（Commit）。网页上拖拽后直接点 "Commit changes" 即可。

等 1-2 分钟，Actions 跑完，贴纸就上线了。打开 Element 的贴纸按钮即可看到（如果没刷新，彻底退出 Element 再开）。

**改名 / 删除贴纸**：在 `source-images/` 里重命名或删除对应图片再提交即可。删图后贴纸也会从站点移除。

## 原理

- sticker id 是图片内容的 sha256，所以**旧图片会自动复用之前的上传**，只有新图片才会上传到 Matrix。
- 加图不需要有效的 Matrix token；只有传新图时才用到。

## 配置 token（仅 token 失效时需要）

在仓库 **Settings → Secrets and variables → Actions → New repository secret** 配置：

| Secret 名 | 值 | 说明 |
|---|---|---|
| `MATRIX_TOKEN` | `mat_...` | Element → 设置 → 帮助与关于 → Access Token 复制。失效时来这里更新。 |
| `HOMESERVER` | `https://matrixel.weetar.com` | 一般不用改，不填则默认这个值。 |

Matrix token 会失效（重新登录 Element 后旧 token 作废）。失效时：去 Element 复制新的 Access Token，更新 `MATRIX_TOKEN` 这个 Secret，然后到 Actions 页面手动点一次 "Run workflow" 即可。

## 手动触发

Actions 页面 → 左侧 "Update stickers" → "Run workflow" → 选 master → Run。用于 token 更新后补跑，或强制重新打包。

## 站点地址

https://fuyueshiqi.github.io/element-stickers/
