# Sequence Interactive

An interactive environment for visualizing and simulating UML sequence diagrams in the browser. Step through data flows between architectural components, define guard rules, manage variables, and observe how state evolves with each transition — all without a build step.

![Vanilla JS](https://img.shields.io/badge/vanilla-JS-f7df1e?logo=javascript&logoColor=black)
![Mermaid v11](https://img.shields.io/badge/mermaid-v11-ff4785)
![No build](https://img.shields.io/badge/build-none-brightgreen)

---

## Features

- **Interactive simulation** — trigger entry points and step through flows one at a time or in auto-play mode
- **Guard rules** — block a flow with a custom `check(state)` function and display a reason in the inspector
- **Variables** — typed simulation variables scoped to actors or global; inspectable at every step
- **Live editor** — paste a Mermaid sequence diagram, parse it, and apply it to the runtime without reloading
- **Export / Import** — copy the entire simulation state as JSON and restore it later
- **Pure static** — no server, no build, runs directly from the file system or any static host

---

## Project Structure

```
sequence-interactive/
├── index.html              # Single-page shell
├── config/
│   ├── diagram.js          # Actors and flows definition
│   ├── handles.js          # Entry points (trigger buttons)
│   └── rules.js            # Guard conditions per flow
└── runtime/
    ├── main.js             # Bootstrap (Engine + Renderer + panels)
    ├── engine.js           # Simulation engine (queue, state, events)
    ├── renderer.js         # SVG diagram painter + inspector
    ├── store.js            # Persistence layer (localStorage)
    ├── parser.js           # Mermaid diagram parser
    ├── app.js              # Controller (binds UI to engine)
    ├── ui-diagram.js       # Diagram tab UI
    ├── ui-handles.js       # Entry points tab UI
    ├── ui-rules.js         # Rules tab UI
    ├── ui-vars.js          # Variables tab UI
    ├── ui-data.js          # Export / Import tab UI
    └── styles.css          # All styles
```

---

## Quick Start

```bash
git clone https://github.com/your-org/sequence-interactive.git
cd sequence-interactive
# Serve with any static server:
npx serve .
# or
python3 -m http.server 8080
```

Open `http://localhost:8080` in your browser.

> **Note:** The app uses ES modules (`import`/`export`), so it must be served over HTTP — opening `index.html` directly via `file://` will not work in most browsers.

---

## UI Overview

| Tab | Purpose |
|---|---|
| **Diagram** | Paste a Mermaid diagram, parse it, and apply a merge strategy |
| **Entry Points** | Create / edit trigger buttons |
| **Rules** | Create / edit guard rules with visual condition builder |
| **Variables** | Define typed variables scoped to actors |
| **Run** | Trigger handles and watch the simulation |

**Inspector panel** (right drawer) — click any arrow in the diagram to see:
- Current flow status (Active / Done / Blocked / Pending)
- Applied actions
- Variables scoped to this step's actors

**Data panel** — export the full simulation state as JSON, edit it, and import it back.

---

## Keyboard & Controls

| Control | Action |
|---|---|
| **⏭ Step** | Execute the next flow in the queue |
| **⏮ Restart** | Reset the current handle's queue and re-run from start |
| **▶ Auto / ⏸ Pause** | Toggle auto-play at the configured speed |
| Speed slider | Set auto-play interval (0.5 s – 5 s) |
| ♻️ Reset | Clear all simulation state |

---

## State Persistence

Simulation state (completed flows, variables, entry points, rules, custom diagram) is auto-saved to `localStorage` under the key `seq_interactive_v2`. Use the **Data** tab to inspect, edit, or reset the stored state.

---

## Technology

| Layer | Technology |
|---|---|
| Rendering | Vanilla JS + DOM / SVG manipulation |
| Sequence diagram | [Mermaid v11](https://mermaid.js.org/) via CDN importmap |
| Persistence | `localStorage` |
| Bundler | None — native ES modules |
| Deployment | Any static host (GitHub Pages, Netlify, etc.) |
