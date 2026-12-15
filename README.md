# Embedded Path

![Embedded Path](public/thumbnail.png)

A browser game that teaches embedded electronics, from a battery, a resistor and an LED on a breadboard up to microcontrollers.

> [!WARNING]
> **For entertainment and general education only.** The simulator is simplified: a circuit that is safe in the game can be dangerous in reality. The creator accepts no liability for any damage that results from using this game or its code; you alone are responsible. Before you build anything real, check what is legal where you are and whether you need a licence, never work on mains voltage unless you are qualified, and read the manuals and datasheets of every part first. Read the full [disclaimer](DISCLAIMER.md).

## Develop

```sh
npm install
npm run dev        # local dev server
npm test           # simulator and rules tests
npm run build      # typecheck + production build into dist/
```

## Layout

| Path | What |
|---|---|
| `src/circuit/` | Breadboard geometry, parts, netlist, placement rules |
| `src/sim/` | DC solver (nodal analysis + Newton–Raphson) and circuit analysis |
| `src/views/` | Breadboard and schematic SVG views, pan/zoom |
| `src/challenge/` | Challenge definitions and the challenge screen |
| `src/map/` | Hex progress map |
| `src/ui/` | Menu, top bar, dialogs, theme |
| `src/analytics.ts` | Anonymous play statistics (GoatCounter, live site only) |

## Disclaimer

See [DISCLAIMER.md](DISCLAIMER.md) (English and Czech). In short: entertainment and education only, no liability of any kind, and you alone are responsible for whatever you build.

## License

Embedded Path is source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE).

- **Free** for any non-commercial use: playing, learning, teaching in schools, hobby projects, research, charities and public bodies. You may read, change and share the code under the same terms.
- **Commercial use** (selling it, using it in a paid product or course, or inside a company for its business) needs a separate license. Ask for one by [opening an issue](https://github.com/zdenekru/embedded-path/issues) or through [my GitHub profile](https://github.com/zdenekru).
