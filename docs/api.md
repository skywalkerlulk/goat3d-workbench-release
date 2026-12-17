# API guide

Base URL during local development: `http://127.0.0.1:8000`. Open `/docs` for the generated OpenAPI schema, request fields and current response models.

## Main resources

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Backend availability |
| GET | `/api/models` | Installed provider capabilities |
| GET | `/api/examples` | List installed real-scan examples only |
| POST | `/api/examples/{example_id}/load` | Load an example as a scene |
| POST | `/api/scenes` | Upload multipart `file`, `unit`, `up_axis` |
| GET | `/api/scenes/{scene_id}` | Scene and individual metadata |
| GET | `/api/scenes/{scene_id}/points` | Bounded point preview |
| POST | `/api/scenes/{scene_id}/segment` | Enqueue geometry separation |
| POST | `/api/scenes/{scene_id}/instances/{instance_id}/complete` | Enqueue completion with an installed provider |
| POST | `/api/scenes/{scene_id}/instances/{instance_id}/parts` | Enqueue part segmentation with an installed provider |
| POST | `/api/scenes/{scene_id}/instances/{instance_id}/results` | Import an existing completed or part-labelled result |
| GET | `/api/jobs/{job_id}` | Read task status and result scene |
| POST | `/api/jobs/{job_id}/cancel` | Request cancellation |
| GET | `/api/scenes/{scene_id}/export` | Download scene or individual ZIP |

Example upload:

```bash
curl -F 'file=@scene.ply' -F 'unit=m' -F 'up_axis=z' \
  http://127.0.0.1:8000/api/scenes
```

Example separation request:

```json
{
  "remove_ground": true,
  "eps": 0.10,
  "min_points": 12
}
```

Distances such as `eps` use the processing frame's metres. Geometry grouping does not use reference animal IDs.

The optional `max_instances` request field may lower the service resource limit. Omit it to use `GOAT3D_MAX_INSTANCES` (default256, allowed1–1024); it is not an expected animal count. Procedural example IDs are unavailable and return404.

## Point preview

`GET /api/scenes/{scene_id}/points` accepts `instance_id`, `stage` and `limit`. The stage is `observed`, `completed`, or `parts`.

```json
{
  "positions": [[0.1, 0.2, 0.3]],
  "colors": [[0.2, 0.5, 0.4]],
  "point_ids": [42],
  "total": 1,
  "source": "observed",
  "sampled": false
}
```

Colours use RGB values in the 0–1 range. Optional part IDs follow the configured provider's schema. The response includes `instance_ids` when available and a `preview_sampling` description. Bounded segmented previews allocate samples across positive instance IDs with a limited background share; part-labelled previews allocate across parts. Samples retain their original point IDs. The frontend requests 40,000 points by default and loads individual clouds on selection. Point previews are for rendering; processing and exports use complete stored data and metadata.

## Task lifecycle

Tasks move through `queued`, `running`, and `completed`, or finish as `failed` / `cancelled`. Progress describes actual processing stages. `result_scene_id` identifies the scene to reload after completion.

Cancellation is cooperative. A task already inside a numerical operation may finish that operation before observing the request; the UI should keep its state until the backend reports a terminal result.

## Missing models

Completion and part segmentation return HTTP409 when the relevant model is unavailable:

```json
{
  "detail": {
    "code": "model_not_configured",
    "message": "Configure the corresponding model provider before inference."
  }
}
```

The wording can vary by provider. Clients should use `detail.code` to select the appropriate translated message. A demo result is not a fallback inference result.

## Import an existing result

The result-import endpoint accepts multipart `file`, `stage` (`completed` or `parts`), and `source_stage` (`observed` or `completed`, default `observed`). Completion files contain XYZ in the current scene metre frame. A part result must contain integer `part_id` in the 0–8 range and coordinates that match its source stage point by point. Imports are recorded as imported results rather than newly executed model predictions.

## Reserved measurement data

Per-animal metadata reserves measurements, landmarks, section geometry and weight estimates. These fields remain empty or null with a not-implemented state in this release. Their existence is not an indication that a measurement was performed.
