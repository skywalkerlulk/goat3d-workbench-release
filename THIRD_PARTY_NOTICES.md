# Third-party notices

The MIT licence in this repository covers original Goat3D Workbench source and documentation. It does not relicense dependencies, external models, checkpoints, datasets or locally supplied examples.

## Runtime dependencies

Dependencies are installed through their package managers rather than copied into this repository. Their original copyright and licence files accompany their packages.

| Component | Upstream | Licence family |
| --- | --- | --- |
| React | <https://github.com/facebook/react> | MIT |
| Three.js | <https://github.com/mrdoob/three.js> | MIT |
| React Three Fiber | <https://github.com/pmndrs/react-three-fiber> | MIT |
| Drei | <https://github.com/pmndrs/drei> | MIT |
| Vite | <https://github.com/vitejs/vite> | MIT |
| TypeScript | <https://github.com/microsoft/TypeScript> | Apache-2.0 |
| Lucide | <https://github.com/lucide-icons/lucide> | ISC |
| FastAPI | <https://github.com/fastapi/fastapi> | MIT |
| Uvicorn | <https://github.com/encode/uvicorn> | BSD-3-Clause |
| NumPy | <https://github.com/numpy/numpy> | BSD-3-Clause; bundled components retain additional notices |
| SciPy | <https://github.com/scipy/scipy> | BSD-3-Clause; bundled components retain additional notices |
| python-multipart | <https://github.com/Kludex/python-multipart> | Apache-2.0 |

The installed package metadata and locked dependency versions are authoritative for an actual distribution, including transitive dependencies. Development tools such as pytest and HTTPX retain their package licences.

PLY vertex reading and writing are implemented in the workbench. The GPL-licensed `python-plyfile` package is not a default runtime dependency.

## Optional model implementations

Model providers are an extension boundary. No third-party model implementation or checkpoint is bundled by default. A provider must retain the notices and licence of its implementation and publish separate terms for any accompanying checkpoint. Referencing AdaPoinTr, PointNet-style methods or another architecture does not include its code or weights in this distribution.

## Example geometry and screenshots

Internal deterministic geometry fixtures are original workbench code used by automated tests. They are not listed or loaded as product examples, and do not represent biological ground truth.

Raw scan files, checkpoints and operator inference files are excluded from Git. Reference figure PNGs in `frontend/public/reference/girth/` are included for interface illustration. File checksums are recorded in `manifest.json`; no original scan is included. The reference assets retain their source ownership and are separate from the software licence.

## Presentation references

The project-page information hierarchy was informed by the public Pointcept, SAM 3D Objects and Concerto pages. No logo, figure, model weight or source implementation from these projects is incorporated merely through that reference.
