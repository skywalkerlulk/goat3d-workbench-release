<div align="center">

# Goat3D Workbench

### See the scene. Find each goat.

A bilingual, browser-based workspace for goat point-cloud exploration and individual analysis.

The dataset and research code will be made publicly available upon acceptance of the paper.

[简体中文](README.zh-CN.md) · [Quick start](#quick-start) · [API](docs/api.md) · [Model integration](docs/models.md)

<a href="docs/assets/overview.png"><img src="docs/assets/overview.png" alt="Goat3D spatial workbench" width="100%"></a>

</div>

## Geometry, in view

Orbit a scene, separate individual animals and move straight into a focused view. Goat3D brings import, geometry separation, individual inspection and export into one workspace, with connection points for completion and body-part models.

- **Spatial viewer** — mouse and keyboard navigation, perspective/orthographic projection, standard views and clear individual views.
- **Individual workspace** — ground removal, CPU geometry separation, searchable candidates, visibility controls and per-animal export.
- **Presentation tools** — light/dark backgrounds, guide layers, relative-height colours, PNG and transparent PNG capture, fullscreen and focus mode.
- **Model connections** — independent completion and body-part providers, linked comparison and result import.
- **Measurement workspace** — reserved body measurements, chest/abdomen contour gallery and weight prediction.
- **Two languages** — 中文 / English throughout.

## Quick start

Use Python 3.12+ and a current Node.js LTS version.

```bash
./scripts/start.sh
```

The launcher installs the declared dependencies and starts the [workbench](http://127.0.0.1:5173) and [API documentation](http://127.0.0.1:8000/docs). On macOS, you can also double-click `scripts/start.command`. Press **Ctrl+C** in the launcher to stop both services.

<details>
<summary>Manual setup and configuration</summary>

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.lock
npm --prefix frontend ci

# Terminal 1, from the repository root
.venv/bin/python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000

# Terminal 2
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Configure `GOAT3D_PYTHON`, `GOAT3D_API_PORT`, `GOAT3D_UI_PORT` and `GOAT3D_DATA_DIR` in your environment. See [.env.example](.env.example). Earlier `SHEEP3D_` settings remain accepted; an explicitly set `GOAT3D_` value takes precedence. Existing language preferences and installation markers migrate automatically.

</details>

## From scene to individual

1. **Import** a PLY, PCD, TXT or XYZ file, or choose an installed real-scan sample.
2. **Set the frame** by confirming units and the up-axis. Processing uses metres and Z-up.
3. **Separate** the ground and spatial animal candidates, then inspect the list.
4. **Focus** on an individual to explore its geometry, compare available results or use a configured model.
5. **Export** the scene or an individual with original point IDs and processing metadata.

<a href="docs/assets/workbench.png"><img src="docs/assets/workbench.png" alt="Scene workspace" width="100%"></a>

<a href="docs/assets/individual.png"><img src="docs/assets/individual.png" alt="Individual inspection" width="100%"></a>

The left menu selects a tool; the right inspector follows the selected scene or animal. Arrow keys move the camera when the viewport has focus. **Display** contains projection, colour, guide-layer and capture controls.

The viewer displays 40k points by default, with 80k and 160k options. Navigation uses a temporary 12k budget and restores detail afterwards. Idle viewports render on demand. Processing and export use the full stored cloud.

## Capabilities

| Module | Status |
| --- | --- |
| Viewing, import and export | Ready |
| Ground removal and individual separation | CPU geometry baseline |
| Completion | Provider interface; checkpoint required |
| Body-part segmentation | Provider interface and result visualization |
| Body measurements | Reserved: BH, BL, CG, AG, CW, RW |
| Girth sections | Chest/abdomen contour gallery; live extraction reserved |
| Weight prediction | Reserved |

<a href="docs/assets/sections.png"><img src="docs/assets/sections.png" alt="Chest and abdomen contour gallery" width="100%"></a>

The geometry baseline works best for spatially separated animals. Contact and fragmented observations can require adjustment. Service capacity is configurable through `GOAT3D_MAX_INSTANCES` (default256, range1–1024). See [formats](docs/formats.md), [model integration](docs/models.md) and the [reference gallery](docs/reference-gallery.md).

## Data and models

Uploaded files and results are stored in ignored `data/runtime/`. Optional real-scan samples live in `data/local_samples/`; without installed samples, upload a cloud to begin. The illustrated multi-animal examples are rigid assemblies of existing single-animal scans with an analytic floor. Preview images use reduced display density.

Scans, checkpoints and local results are distributed separately from the software. Compatible checkpoints will be listed with their configuration and checksums when released.

## Development

```bash
.venv/bin/python -m pip install -r backend/requirements-dev.txt
./scripts/check.sh
```

With both services running:

```bash
PLAYWRIGHT_CHANNEL=chrome npm --prefix frontend run test:browser
PLAYWRIGHT_CHANNEL=chrome npm --prefix frontend run test:tools
PLAYWRIGHT_CHANNEL=chrome npm --prefix frontend run test:reserved
npm --prefix frontend run test:performance
```

Install Chrome or a [Playwright Chromium browser](https://playwright.dev/docs/browsers). Real-scan-dependent checks require local sample installation. Project layout and contribution guidance are in [Contributing](docs/contributing.md).

## Roadmap

- [x] Bilingual point-cloud viewer and individual workflow
- [x] Geometry separation, export and model-provider interfaces
- [x] Display controls and capture tools
- [ ] Compatible completion and body-part checkpoints
- [ ] Contact-scene refinement
- [ ] Live body measurements, cross-sections and weight estimation

## Licence

Original source is available under the [MIT licence](LICENSE). Dependencies, model implementations, checkpoints and datasets retain their own terms; see [third-party notices](THIRD_PARTY_NOTICES.md).

Project-page presentation was informed by [FoundationPose](https://nvlabs.github.io/FoundationPose/), [Concerto](https://pointcept.github.io/Concerto/) and [SAM 3D Objects](https://github.com/facebookresearch/sam-3d-objects).
