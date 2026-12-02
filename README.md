# Embedded Path

A browser game that teaches embedded electronics, from a battery, a resistor and an LED on a breadboard up to microcontrollers. See [docs/PLAN.md](docs/PLAN.md) for the design and phases.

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
