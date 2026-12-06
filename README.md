# Embedded Path

![Embedded Path](public/thumbnail.png)

A browser game that teaches embedded electronics, from a battery, a resistor and an LED on a breadboard up to microcontrollers.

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

## License

Embedded Path is source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE).

- **Free** for any non-commercial use: playing, learning, teaching in schools, hobby projects, research, charities and public bodies. You may read, change and share the code under the same terms.
- **Commercial use** (selling it, using it in a paid product or course, or inside a company for its business) needs a separate license. Ask for one by [opening an issue](https://github.com/zdenekru/embedded-path/issues) or through [my GitHub profile](https://github.com/zdenekru).
