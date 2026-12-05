# Monomoon Translator

[Use the online tool](https://akaisorani.github.io/monomoon-translator/) · [简体中文](README.md)

Decode puzzle symbols from **Monomoon** screenshots into English and digits. The browser restores word boundaries, suggests likely readings for unclear letters, and automatically translates English into Simplified Chinese.

## How to use it

1. Open the [translator](https://akaisorani.github.io/monomoon-translator/). Drop a screenshot, choose an image file, or paste a screenshot with **Ctrl+V**.
2. Check the highlights on the image. Drag across a clue to decode just that area.
3. Edit or copy the English result. Expand **原始识别** to review the raw text and suggested corrections. A `?` marks a symbol that still needs checking.
4. The **简体中文** box shows a loading indicator while the translation is fetched. A number wheel is read **clockwise** from `0` at the top.

## Screenshot examples

<details open>
<summary>Text clue</summary>

![Monomoon screenshot with a line of encoded puzzle text at the bottom](examples/symbol-text.png)

Decoded English is `a key within the pages`.

</details>

<details>
<summary>Number wheel</summary>

<img src="examples/number-wheel.png" alt="The circular Monomoon number wheel, with the zero symbol near the top" width="470">

The wheel reads `0123456789` clockwise from the top.

</details>

## Local use and translation quota

Download or clone the repository and open `index.html` in a browser. Image recognition and word segmentation run locally. Online translation sends English text directly from the browser to the [free anonymous MyMemory API](https://mymemory.translated.net/doc/usagelimits.php).

MyMemory publishes a free anonymous allowance of 5,000 characters per day. The service sees the visitor's public IP, so visitors on separate public IPs generally have separate allowances. Visitors sharing one public internet connection may share its allowance. [MyMemory API specification](https://mymemory.translated.net/doc/spec.php)

## Project files

- `index.html` and `app.js` — browser interface
- `decoder.js` and `glyphs.js` — symbol and number wheel recognition
- `segment.js` and `english-words.js` — word segmentation and frequency data
- `translate.js` — MyMemory requests
- `examples/` — in-game screenshot examples

This is a fan-made tool. The sample screenshots come from the Monomoon game. English word frequencies are adapted from Robyn Speer's [wordfreq](https://github.com/rspeer/wordfreq) data under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See `english-words.js` for the upstream sources.
