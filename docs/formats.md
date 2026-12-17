# Point-cloud formats and coordinates

[English overview](../README.md) · [中文说明](../README.zh-CN.md)

## Import

| Extension | Supported encoding | Required information |
| --- | --- | --- |
| `.ply` | ASCII and binary vertex data | `x`, `y`, `z`; optional RGB |
| `.pcd` | ASCII and uncompressed binary | `x`, `y`, `z`; optional RGB |
| `.txt`, `.xyz` | UTF-8 text | XYZ numeric columns |

PCD `binary_compressed` is not supported in this release and returns a clear format error. Convert it to ASCII or uncompressed binary before importing. Arbitrary polygon meshes and Gaussian-splat PLY files are outside the point-cloud contract.

The initial import limit is 128MiB and 2,000,000 points per file. The health endpoint reports the active limits. Preview requests can render up to 400,000 sampled points without changing the stored source.

Select the input unit (`m`, `cm`, or `mm`) and up-axis (`z`, `y`, or `-y`) during import. Values are converted once into metres with Z-up. The source file, point-row identities and coordinate-conversion metadata are retained. This is a unit/frame conversion, not per-animal shape normalisation.

Text files should contain one point per row. A minimal example is:

```text
0.120 0.230 0.410
0.125 0.235 0.415
0.130 0.240 0.420
```

Whitespace and comma-separated numeric text are accepted. Three columns contain XYZ; exactly six columns can provide XYZ and RGB. Additional columns are not treated as ground-truth instance or part labels.

Non-finite coordinates, empty point sets and unsupported layouts are rejected with a structured error. Importing a labelled result and running an inference task are different operations; input label fields do not establish model accuracy.

## Display and processing

- Display requests can limit the number of rendered points. `sampled` and `total` describe the preview; export retains the stored points.
- Individual-separation labels are scene-local candidate IDs, not permanent animal identities.
- Ground removal is based on supported near-horizontal geometry. A failed estimate is reported rather than silently assuming that a user's floor is at Z=0.
- Noise, uncertain points and processing flags remain distinguishable from candidate animals.

## Export

ZIP exports contain point-cloud files and JSON metadata. Preserve the archive together: the JSON sidecars describe units, transforms, source point IDs, model/algorithm version and stage provenance.

Observed points and generated predictions are distinct stages. Generated points are not added to the source observation and are not assigned an observed source row. Body measurements, cross-sections, landmarks and weight estimates remain empty until their respective modules are implemented.

## 中文要点

导入时必须确认单位和向上轴，软件统一到米制Z向上。大点云预览可以抽样，但原始点和导出文件保持完整。PLY支持ASCII与二进制顶点，PCD支持ASCII及未压缩二进制，当前不支持PCD压缩二进制。分割编号是当前场景中的候选编号；生成点与观测点分开保存。
