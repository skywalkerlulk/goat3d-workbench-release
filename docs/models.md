# Model integration

The default installation runs the viewer and CPU geometry baseline. Completion and body-part segmentation require an operator-installed provider and a compatible checkpoint. PyTorch, custom CUDA operations and weights are optional model dependencies, not requirements for the basic software.

## Separation of responsibilities

- **Scene separation stage:** this release runs `geometry_cpu` on observed XYZ and returns candidate membership for original point IDs. A learned scene-model adapter is a future extension, not an installed PointNet checkpoint.
- **Completion provider:** receives one observed animal and returns generated predictions, with transformations that map them back to the scene's metre coordinates.
- **Part provider:** returns per-point labels in the current 0–8 API convention; declare the actual label meaning with `label_schema` in the model manifest.

The UI queries `/api/models` before requesting a model task. Keep missing models in the `not_configured` state and use `model_not_configured` for attempted inference. Do not return an interpolated cloud or a saved demo as a successful inference on a user's upload.

## Register a local provider

Set `GOAT3D_MODEL_MANIFEST` to a trusted local JSON file, then restart the backend. The module in `entrypoint` must be importable in the backend environment; the checkpoint is an operator-installed local file.

```json
{
  "completion": {
    "entrypoint": "my_goat_provider.completion:predict",
    "checkpoint": "/absolute/path/to/completion.pth",
    "config": {},
    "version": "my-model-v1"
  },
  "parts": {
    "entrypoint": "my_goat_provider.parts:predict",
    "checkpoint": "/absolute/path/to/parts.pth",
    "config": {},
    "version": "my-parts-v1",
    "label_schema": "goat5"
  }
}
```

The callable receives `points_xyz_m`, `point_ids`, `checkpoint`, and `config`. A completion provider returns `{"positions": ...}` containing an N×3 array already mapped into scene metre coordinates. A part provider returns `{"part_ids": ...}` with one integer per input point. Supply the part-label schema with the provider's documented configuration. The backend records the source stage, declared label schema (or `goat_parts_0_to_8_unspecified`), provider input/output counts, version and the measured checkpoint SHA256. An optional `checkpoint_sha256` in the manifest is checked before inference. Private checkpoint paths are not copied into exported model-result metadata.

The manifest points to executable Python adapters; configure it locally as an operator rather than accepting modules or checkpoint paths from ordinary point-cloud uploads.

## Provider contract

The backend provider module is the executable source of truth for registration and method signatures. Keep adapters self-contained and install model-specific dependencies in the inference environment. Do not import a research workspace through a machine-specific absolute path.

The workbench automatically records provider/version, measured checkpoint SHA256, source stage, point counts and a declared schema. Model-internal sampling IDs, transforms and quality estimates remain the adapter’s responsibility; this generic API does not reconstruct them automatically. A released adapter should retain these fields alongside every result:

| Field | Meaning |
| --- | --- |
| `provider` / `model_version` | Implementation and compatible configuration |
| Checkpoint checksum | The exact installed weights |
| Input point IDs | Which observed source rows were used |
| Input/output point counts | Actual inference budget |
| Forward/inverse transforms | Reversible mapping to the scene frame |
| Label schema | Meaning of part IDs, including unknown |
| Quality flags | Unsupported or uncertain cases |

## Coordinates and provenance

Preserve the full observed individual separately from the model's sampled input. A typical AdaPoinTr adapter samples 2048 observed points and produces 16384 predictions, but this is model configuration rather than a universal API requirement.

The model transform must be derived from observed input and be reversible. Do not independently resize or re-align body regions. Generated points carry generated provenance; they do not reuse original observation IDs.

## Body-part labels

The interface can describe a coarse schema such as head/neck, chest, abdomen, rump and legs. A finer schema may add four model-specific leg labels. Unordered leg slots must not be renamed left-front/right-front/left-rear/right-rear without a validated mapping.

The operator should declare whether labels apply to the observed cloud, generated predictions, or both. An unknown label remains valid for unsupported points.

## Checkpoint release checklist

For each released model, provide its download URL, checksum, configuration, compatible provider version, dependency instructions, input/output contract, label schema, example command and model/data licence. Release model-specific accuracy evidence separately from software-capacity claims.

No public download is implied by an empty model entry. Future releases will add compatible checkpoint records after the files and instructions are available.
