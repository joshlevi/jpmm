# jpmm

An interactive "drip painting" toy in the spirit of Jackson Pollock: move the
mouse to trail paint across the canvas and click to change colors. It's a
browser port of a Flash animation, served as a single static HTML page.

## What's in here

| File              | Purpose                                                                 |
| ----------------- | ----------------------------------------------------------------------- |
| `index.html`      | The playable page. Contains the animation data and a small bootstrap.   |
| `jpmm.swf`        | The original Adobe Flash source the page was generated from.            |
| `LICENSE`         | GNU Affero General Public License v3.                                    |
| `.gitattributes`  | Line-ending normalization.                                              |

## Running it

It's a static page — no build step and no server required. Open `index.html`
in a browser, or serve the folder over HTTP, e.g.:

```sh
python3 -m http.server
# then visit http://localhost:8000/
```

## How it works

`index.html` was produced with [Google Swiffy][swiffy], which converts an
Adobe Flash `.swf` into HTML5. The page has two parts:

- a large `swiffyobject` — the animation's shapes, fonts, and ActionScript,
  transcoded to JSON; and
- the Swiffy runtime, loaded from Google's CDN
  (`https://www.gstatic.com/swiffy/v7.0/runtime.js`), which renders that
  object into the `#swiffycontainer` element.

**External dependency / fragility:** the page relies on that runtime being
served from `gstatic.com`. Google [retired the Swiffy product in 2016][retired];
the CDN-hosted runtime has continued to work, but it is outside this repo's
control and could stop responding at any time. If the animation ever renders as
a blank page, that dependency is the first thing to check. `jpmm.swf` is kept in
the repo so the animation can be re-exported or reimplemented if that happens.

## Credits

The artwork this is based on carries the following attribution (taken from the
text embedded in `jpmm.swf`):

> "Jackson Pollock .org", Miltos Manetas, 2003.
> Unique edition, Blow de la Barra Gallery, London, UK.
>
> Flash animation based on "Splatter", a work by Michal Migurski offered under
> a Creative Commons license.
> <http://stamen.com/projects/splatter> — ©2003 Michal Migurski, Stamen Design.

## License

Released under the GNU Affero General Public License v3. See [`LICENSE`](LICENSE).

[swiffy]: https://en.wikipedia.org/wiki/Google_Swiffy
[retired]: https://en.wikipedia.org/wiki/Google_Swiffy
