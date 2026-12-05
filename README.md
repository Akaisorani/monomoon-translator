# monomoon幻月迷踪翻译器

[在线使用](https://akaisorani.github.io/monomoon-translator/) · [English README](README.en.md)

把 **Monomoon 幻月迷踪** 游戏截图里的谜题符号还原成英文和数字。网页会自动分词，用词典和同图文字辅助判断模糊字母，并把英文自动翻译成简体中文。

## 使用方法

1. 打开[在线工具](https://akaisorani.github.io/monomoon-translator/)，拖入截图、点击选择图片，或按 **Ctrl+V** 粘贴。
2. 网页会标出已识别的区域。截图有多个谜题时，可用鼠标框选一段单独识别。
3. 英文可以直接编辑并复制。「原始识别」可查看分词前的文字和推测记录，`?` 表示仍待确认的符号。
4. 截图识别完成或英文编辑暂停后，简体中文框会自动等待并显示译文。数字盘从顶部的 `0` 起按**顺时针**读取。

## 截图示例

<details open>
<summary>文字线索</summary>

![Monomoon 谜题截图，底部有一行加密符号](examples/symbol-text.png)

识别结果为 `a key within the pages`，意思是“书页里的一把钥匙”。

</details>

<details>
<summary>数字盘</summary>

<img src="examples/number-wheel.png" alt="Monomoon 的圆形数字盘，顶部有零的符号" width="470">

从顶部开始按顺时针读取，结果为 `0123456789`。

</details>

## 本地使用与翻译额度

下载或克隆仓库后，双击 `index.html` 即可使用。截图识别和英文分词都在浏览器本机完成。自动翻译会直接把英文发送给 MyMemory，使用[免费匿名翻译接口](https://mymemory.translated.net/doc/usagelimits.php)，需要联网。

MyMemory 公布的匿名额度为每天 5,000 个字符。本站的请求由访客浏览器直接发出，按服务看到的公网 IP 计量。不同公网 IP 通常各自计量，共用同一个公网出口的访客可能共享额度。[MyMemory 接口说明](https://mymemory.translated.net/doc/spec.php)

## 项目文件

- `index.html`、`app.js` — 页面与交互
- `decoder.js`、`glyphs.js` — 字符识别和顺时针数字盘识别
- `segment.js`、`english-words.js` — 英文分词与词频
- `translate.js` — MyMemory 翻译请求
- `examples/` — 游戏截图示例

这是玩家制作的工具。示例截图来自 Monomoon 游戏。英文词频数据改编自 Robyn Speer 的 [wordfreq](https://github.com/rspeer/wordfreq)，依 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 提供，数据来源见 `english-words.js`。
