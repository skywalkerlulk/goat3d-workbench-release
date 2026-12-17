import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readLanguagePreference } from "./preferences";
import {
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  Upload,
  Download,
  ChevronDown,
  Check,
  X,
  Eye,
  EyeOff,
  Box,
  Layers3,
  SlidersHorizontal,
  ScanLine,
  Expand,
  Ruler,
  CircleHelp,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Cable,
  Settings2,
  FileUp,
  GitBranch,
  MousePointer2,
  Leaf,
  LockKeyhole,
  CircleDot,
  RefreshCw,
  BookOpen,
  ExternalLink,
  Search,
  Camera,
  Focus,
  Maximize2,
  Minimize2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Weight,
  Layers2,
} from "lucide-react";
import { api, ApiError } from "./api";
import { copy } from "./i18n";
import { PointViewer, type ViewerController } from "./PointViewer";
import { createCameraSyncChannel } from "./cameraSync";
import {
  MeasurementPanel,
  PredictionPanel,
  SectionPanel,
  SectionReferenceCard,
  GirthGallery,
  type SectionKind,
} from "./ReservedTools";
import type {
  Cloud,
  Example,
  Instance,
  Job,
  Language,
  Model,
  Scene,
  Stage,
} from "./types";
const palette = [
  "#1473E6",
  "#E07931",
  "#13A0A4",
  "#9561C9",
  "#D65A73",
  "#52963F",
  "#4965BD",
  "#B88424",
  "#BA5CAB",
  "#318BB2",
  "#A05E43",
  "#7362A7",
  "#4A987E",
  "#BD6D53",
  "#687B94",
];
function Logo({ small = false }: { small?: boolean }) {
  return <span className={`brand ${small ? "small" : ""}`}>Goat3D</span>;
}
function SettingSwitch({
  label,
  checked,
  onChange,
  testId,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  testId: string;
}) {
  return (
    <div className="switch-row">
      <span>{label}</span>
      <button
        className={`toggle ${checked ? "checked" : ""}`}
        data-testid={testId}
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
      >
        <i />
      </button>
    </div>
  );
}
function App() {
  const [language, setLanguage] = useState<Language>(() =>
    readLanguagePreference(localStorage),
  );
  const cameraSync = useMemo(createCameraSyncChannel, []);
  const t = copy[language];
  const [route, setRoute] = useState(location.pathname);
  const [examples, setExamples] = useState<Example[]>([]),
    [models, setModels] = useState<Model[]>([]),
    [connected, setConnected] = useState(false);
  const [scene, setScene] = useState<Scene | null>(null),
    [cloud, setCloud] = useState<Cloud | null>(null),
    [instanceClouds, setInstanceClouds] = useState<Record<number, Cloud>>({}),
    [selected, setSelected] = useState<number | null>(null),
    [hidden, setHidden] = useState<Set<number>>(new Set());
  const [tab, setTab] = useState<
      | "scene"
      | "display"
      | "instance"
      | "completion"
      | "parts"
      | "measure"
      | "sections"
      | "prediction"
    >("instance"),
    [stage, setStage] = useState<Stage>("observed"),
    [stageCloud, setStageCloud] = useState<Cloud | null>(null),
    [overlay, setOverlay] = useState(true),
    [showGround, setShowGround] = useState(true),
    [resultOpen, setResultOpen] = useState(false),
    [resultStage, setResultStage] = useState<"completed" | "parts">(
      "completed",
    ),
    [partSource, setPartSource] = useState("observed"),
    [compare, setCompare] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false),
    [exampleOpen, setExampleOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [job, setJob] = useState<Job | null>(null),
    [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(
      null,
    );
  const [pointSize, setPointSize] = useState(0.014),
    [displayMode, setDisplayMode] = useState("neutral"),
    [removeGround, setRemoveGround] = useState(true),
    [eps, setEps] = useState(0.1),
    [minPoints, setMinPoints] = useState(12),
    [drop, setDrop] = useState(false),
    [pendingFile, setPendingFile] = useState<File | null>(null),
    [unit, setUnit] = useState("m"),
    [up, setUp] = useState("z");
  const [sectionKind, setSectionKind] = useState<SectionKind>("cg");
  const [sectionPosition, setSectionPosition] = useState(0);
  const [sectionThickness, setSectionThickness] = useState(10);
  const [showSectionReference, setShowSectionReference] = useState(true);
  const [referenceGalleryOpen, setReferenceGalleryOpen] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showAxes, setShowAxes] = useState(false);
  const [showBounds, setShowBounds] = useState(false);
  const [viewerBackground, setViewerBackground] = useState<"light" | "dark">(
    "light",
  );
  const [projection, setProjection] = useState<"perspective" | "orthographic">(
    "perspective",
  );
  const [instanceSearch, setInstanceSearch] = useState("");
  const [focusMode, setFocusMode] = useState(false);
  const viewerController = useRef<ViewerController | null>(null);
  const canvasColumn = useRef<HTMLElement | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  const jobRef = useRef<string | null>(null);
  const navigate = (path: string) => {
    history.pushState(null, "", path);
    setRoute(path);
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    const handler = () => setRoute(location.pathname);
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);
  useEffect(() => {
    localStorage.setItem("goat3d.language", language);
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
    document.title =
      language === "zh"
        ? "Goat3D · 羊只三维工作台"
        : "Goat3D · Individual geometry, clearly seen";
  }, [language]);
  const alertError = useCallback(
    (e: unknown) => {
      const translations: Record<string, string> = {
        model_not_configured: copy[language].noModel,
        point_limit: "点云数量超过当前上限，或文件没有有效点。",
        invalid_ply: "PLY文件头、点数或字段不完整，请检查文件。",
        invalid_pcd: "PCD文件头或点数据不完整，请检查文件。",
        unsupported_encoding:
          "不支持当前编码。PCD请另存为ASCII或binary，PLY请使用标准点属性。",
        invalid_columns: "点云至少需要三列XYZ坐标。",
        invalid_pointcloud: "无法读取此点云，请检查文件格式与字段。",
        instance_limit_exceeded:
          "空间簇数量超过当前服务的处理上限，请调整聚类距离或场景范围；没有丢弃任何簇。",
        geometry_size_limit: "场景空间簇过密，请增大聚类距离或减小场景范围。",
        invalid_parameters: "请检查聚类距离与最小簇点数。",
        offline: copy[language].offlineDesc,
        unsupported_format: "不支持此文件格式，请使用 PLY、PCD、TXT 或 XYZ。",
        unsupported_extension:
          "不支持此文件格式，请使用 PLY、PCD、TXT 或 XYZ。",
        non_finite_coordinates: "点云含有 NaN 或无穷大坐标，请检查原文件。",
        nonfinite_coordinates: "点云含有 NaN 或无穷大坐标，请检查原文件。",
        nonfinite_points: "点云含有 NaN 或无穷大坐标，请检查原文件。",
        too_many_points: "点云超过当前200万点上限，请先抽稀后重试。",
        upload_too_large: "文件超过128 MiB上限，请缩小后重试。",
        part_alignment_mismatch: "部位结果的坐标或点顺序与所选输入不一致。",
        invalid_parts: "部位结果需要整数 part_id，范围为0至8。",
        empty_cloud: "文件没有有效点云。",
        malformed_pcd: "PCD文件内容不完整或格式有误。",
        invalid_coordinates: "点云坐标应为三列有效数值。",
        invalid_stage: "请选择正确的结果类型。",
      };
      const text =
        e instanceof ApiError &&
        (language === "zh" ||
          ["model_not_configured", "offline"].includes(e.code)) &&
        translations[e.code]
          ? translations[e.code]
          : e instanceof Error
            ? e.message
            : String(e);
      setNotice({ text, error: true });
    },
    [language],
  );
  const [previewLimit, setPreviewLimit] = useState(40000);
  const [instanceLoading, setInstanceLoading] = useState(false);
  const previewLimitRef = useRef(previewLimit);
  previewLimitRef.current = previewLimit;
  const instancePreviewCache = useRef(new Map<string, Cloud>());
  const loadedPreviewKey = useRef("");
  const sceneLoadVersion = useRef(0);
  const acceptScene = useCallback(async (next: Scene) => {
    const version = ++sceneLoadVersion.current;
    setBusy(true);
    try {
      // Commit metadata and geometry together: a failed or slower request must
      // never leave a new scene ID paired with the previous scene's points.
      const requestedLimit = previewLimitRef.current;
      const p = await api.points(next.id, null, "observed", requestedLimit);
      if (version !== sceneLoadVersion.current) return;
      setScene(next);
      setCloud(p);
      setSelected(null);
      setInstanceSearch("");
      setHidden(new Set());
      setStage("observed");
      setStageCloud(null);
      setCompare(false);
      cameraSync.reset();
      instancePreviewCache.current.clear();
      loadedPreviewKey.current = `${next.id}:${requestedLimit}`;
      setInstanceClouds({});
      setInstanceLoading(false);
      setDisplayMode(next.instances.length ? "instances" : "neutral");
    } finally {
      if (version === sceneLoadVersion.current) setBusy(false);
    }
  }, []);
  const loadExample = useCallback(
    async (id: string) => {
      setBusy(true);
      setExampleOpen(false);
      setNotice(null);
      try {
        await acceptScene(await api.loadExample(id));
        setConnected(true);
      } catch (e) {
        alertError(e);
      } finally {
        setBusy(false);
      }
    },
    [acceptScene, alertError],
  );
  useEffect(() => {
    mounted.current = true;
    let active = true;
    Promise.all([api.health(), api.examples(), api.models()])
      .then(async ([_, es, ms]) => {
        if (!active) return;
        setConnected(true);
        const realExamples = es.examples.filter(
          (example) => example.kind === "local_scan",
        );
        setExamples(realExamples);
        setModels(ms.models);
        const ex = realExamples[0];
        if (ex) {
          setBusy(true);
          try {
            const s = await api.loadExample(ex.id);
            if (active) await acceptScene(s);
          } catch {
          } finally {
            if (active) setBusy(false);
          }
        }
      })
      .catch(() => {
        if (active) setConnected(false);
      });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [acceptScene]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(
      () => setNotice(null),
      notice.error ? 14000 : 5000,
    );
    return () => clearTimeout(timer);
  }, [notice]);
  const refresh = async () => {
    setBusy(true);
    try {
      await api.health();
      const [es, ms] = await Promise.all([api.examples(), api.models()]);
      setConnected(true);
      const realExamples = es.examples.filter(
        (example) => example.kind === "local_scan",
      );
      setExamples(realExamples);
      setModels(ms.models);
      if (!scene && realExamples[0])
        await acceptScene(await api.loadExample(realExamples[0].id));
    } catch (e) {
      setConnected(false);
      alertError(e);
    } finally {
      setBusy(false);
    }
  };
  const runJob = async (request: () => Promise<Job>) => {
    setNotice(null);
    try {
      const j = await request();
      setJob(j);
      jobRef.current = j.id;
    } catch (e) {
      alertError(e);
    }
  };
  useEffect(() => {
    if (!job || !["queued", "running"].includes(job.status)) return;
    let active = true;
    const poll = async () => {
      try {
        const result = await api.job(job.id);
        if (!active) return;
        setJob(result);
        if (result.status === "completed") {
          jobRef.current = null;
          const id = result.result_scene_id || scene?.id;
          if (id) {
            const updated = await api.scene(id);
            await acceptScene(updated);
            if (
              (result.kind === "completion" || result.kind === "parts") &&
              result.instance_id
            ) {
              setSelected(result.instance_id);
              setStage(result.kind === "completion" ? "completed" : "parts");
              setTab(result.kind === "completion" ? "completion" : "parts");
            }
          }
          setNotice({ text: t.jobDone });
        } else if (result.status === "failed") {
          jobRef.current = null;
          setNotice({ text: result.error?.message || t.failed, error: true });
        }
      } catch (e) {
        if (active) alertError(e);
      }
    };
    const timer = window.setInterval(poll, 800);
    poll();
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [
    job?.id,
    job?.status,
    scene?.id,
    acceptScene,
    alertError,
    t.jobDone,
    t.failed,
  ]);
  useEffect(() => {
    if (!scene) return;
    const key = `${scene.id}:${previewLimit}`;
    if (loadedPreviewKey.current === key) return;
    let active = true;
    setBusy(true);
    instancePreviewCache.current.clear();
    setInstanceClouds({});
    api
      .points(scene.id, null, "observed", previewLimit)
      .then((next) => {
        if (!active) return;
        loadedPreviewKey.current = key;
        setCloud(next);
      })
      .catch((error) => active && alertError(error))
      .finally(() => active && setBusy(false));
    return () => {
      active = false;
    };
  }, [scene?.id, previewLimit]);

  // Fetch only the selected animal; the list uses scene metadata.
  useEffect(() => {
    if (!scene || !selected) {
      setInstanceLoading(false);
      return;
    }
    const key = `${scene.id}:${selected}:${previewLimit}`;
    const cached = instancePreviewCache.current.get(key);
    if (cached) {
      instancePreviewCache.current.delete(key);
      instancePreviewCache.current.set(key, cached);
      setInstanceClouds({ [selected]: cached });
      setInstanceLoading(false);
      return;
    }
    let active = true;
    setInstanceLoading(true);
    api
      .points(scene.id, selected, "observed", previewLimit)
      .then((next) => {
        if (!active) return;
        instancePreviewCache.current.set(key, next);
        while (instancePreviewCache.current.size > 3) {
          const oldest = instancePreviewCache.current.keys().next().value;
          if (oldest !== undefined) instancePreviewCache.current.delete(oldest);
        }
        setInstanceClouds({ [selected]: next });
      })
      .catch((error) => active && alertError(error))
      .finally(() => active && setInstanceLoading(false));
    return () => {
      active = false;
    };
  }, [scene?.id, selected, previewLimit]);

  const select = (id: number | null) => {
    cameraSync.reset();
    setSelected(id);
    if (id)
      setHidden((old) => {
        const next = new Set(old);
        next.delete(id);
        return next;
      });
    setStage("observed");
    setStageCloud(null);
  };
  useEffect(() => {
    if (!scene || !selected || stage === "observed") {
      setStageCloud(null);
      return;
    }
    let active = true;
    api
      .points(scene.id, selected, stage, previewLimit)
      .then((p) => active && setStageCloud(p))
      .catch(alertError);
    return () => {
      active = false;
    };
  }, [scene?.id, selected, stage, previewLimit, alertError]);
  const instanceByPoint = useMemo(() => {
    const map = new Map<number, number>();
    Object.entries(instanceClouds).forEach(([id, c]) =>
      c.point_ids.forEach((p) => map.set(p, Number(id))),
    );
    return map;
  }, [instanceClouds]);
  const viewed = useMemo<Cloud | null>(() => {
    let base = selected ? instanceClouds[selected] || null : cloud;
    if (stage !== "observed" && stageCloud) {
      if (overlay && base && stage === "completed") {
        base = {
          ...stageCloud,
          positions: [...base.positions, ...stageCloud.positions],
          colors: [
            ...base.positions.map(() => [0.25, 0.25, 0.27]),
            ...stageCloud.positions.map(() => [0.0, 0.4, 0.8]),
          ],
          point_ids: [...base.point_ids, ...stageCloud.point_ids],
          instance_ids: [
            ...(base.instance_ids || base.positions.map(() => selected || 0)),
            ...(stageCloud.instance_ids ||
              stageCloud.positions.map(() => selected || 0)),
          ],
          total: base.total + stageCloud.total,
          sampled:
            base.sampled ||
            stageCloud.sampled ||
            base.positions.length + stageCloud.positions.length > previewLimit,
        };
      } else base = stageCloud;
    }
    if (!base) return null;
    if (displayMode === "instances" && !selected && stage === "observed") {
      return {
        ...base,
        colors: base.point_ids.map((id, i) => {
          const inst = base!.instance_ids?.[i] ?? instanceByPoint.get(id);
          if (inst === undefined || inst <= 0)
            return base!.colors?.[i] || [0.72, 0.74, 0.72];
          const color = new ColorHelper(palette[(inst - 1) % palette.length]);
          return color.value;
        }),
      };
    }
    return base;
  }, [
    selected,
    instanceClouds,
    cloud,
    stageCloud,
    stage,
    overlay,
    displayMode,
    instanceByPoint,
    connected,
    previewLimit,
  ]);
  const hiddenPoints = useMemo(() => {
    const indices = new Set<number>();
    viewed?.point_ids.forEach((p, i) => {
      if (
        hidden.has(
          selected ?? viewed?.instance_ids?.[i] ?? instanceByPoint.get(p) ?? 0,
        ) ||
        (!showGround && viewed?.instance_ids?.[i] === 0)
      )
        indices.add(i);
    });
    return indices;
  }, [viewed, hidden, selected, instanceByPoint, showGround]);
  const selectedInstance = scene?.instances.find((i) => i.id === selected);
  const filteredInstances = useMemo(() => {
    const query = instanceSearch.trim().toLowerCase().replace(/\s/g, "");
    return (scene?.instances || []).filter(
      (instance) =>
        !query ||
        [
          `${instance.id}`,
          `${String(instance.id).padStart(2, "0")}`,
          `羊只${String(instance.id).padStart(2, "0")}`,
          `goat${String(instance.id).padStart(2, "0")}`,
        ].some((value) => value.includes(query)),
    );
  }, [scene?.instances, instanceSearch]);
  const stepInstance = (direction: number) => {
    const instances = scene?.instances || [];
    if (!instances.length) return;
    const current = instances.findIndex((instance) => instance.id === selected);
    const next =
      current < 0
        ? direction > 0
          ? 0
          : instances.length - 1
        : (current + direction + instances.length) % instances.length;
    select(instances[next].id);
  };
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await canvasColumn.current?.requestFullscreen();
    } catch (error) {
      alertError(error);
    }
  };
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFocusMode(false);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, []);
  const modules = [
    {
      key: "scene",
      label: language === "zh" ? "场景" : "Scene",
      icon: Layers3,
      detail: language === "zh" ? "数据概览" : "Overview",
    },
    {
      key: "display",
      label: language === "zh" ? "显示" : "Display",
      icon: SlidersHorizontal,
      detail: language === "zh" ? "视图与图层" : "Views & layers",
    },
    {
      key: "instance",
      label: t.instanceTab,
      icon: ScanLine,
      detail: language === "zh" ? "分离每只羊" : "Separate animals",
    },
    {
      key: "completion",
      label: t.completionTab,
      icon: Expand,
      detail: language === "zh" ? "恢复个体几何" : "Restore geometry",
    },
    {
      key: "parts",
      label: t.partsTab,
      icon: GitBranch,
      detail: language === "zh" ? "识别身体部位" : "Body regions",
    },
    {
      key: "measure",
      label: t.measureTab,
      icon: Ruler,
      detail: language === "zh" ? "体尺与截面 · 预留" : "Dimensions · reserved",
    },
    {
      key: "sections",
      label: language === "zh" ? "切片" : "Sections",
      icon: Layers2,
      detail: language === "zh" ? "胸围与腹围参考" : "CG / AG references",
    },
    {
      key: "prediction",
      label: language === "zh" ? "体重预测" : "Prediction",
      icon: Weight,
      detail: language === "zh" ? "等待体重模型" : "Weight model reserved",
    },
  ] as const;
  const activeModule = modules.find((module) => module.key === tab)!;
  const ActiveModuleIcon = activeModule.icon;
  const isWorking = !!job && ["queued", "running"].includes(job.status);
  const handleUpload = async () => {
    if (!pendingFile) return;
    setBusy(true);
    setNotice(null);
    try {
      await acceptScene(await api.upload(pendingFile, unit, up));
      setConnected(true);
      setUploadOpen(false);
      setPendingFile(null);
      navigate("/workspace");
    } catch (e) {
      alertError(e);
    } finally {
      setBusy(false);
    }
  };
  const languageButton = (
    <button
      data-testid="locale-toggle"
      className="language-switch"
      aria-label={language === "zh" ? "Switch to English" : "切换到中文"}
      onClick={() => setLanguage((l) => (l === "zh" ? "en" : "zh"))}
    >
      <span className={language === "zh" ? "active" : ""}>
        {language === "en" ? "ZH" : "中"}
      </span>
      <i />
      <span className={language === "en" ? "active" : ""}>EN</span>
    </button>
  );
  const openUpload = (file?: File) => {
    if (file) setPendingFile(file);
    setUploadOpen(true);
  };
  const exampleMenu = (
    <div className="example-wrap">
      <button
        data-testid="example-select"
        className="button subtle"
        onClick={() => setExampleOpen(!exampleOpen)}
      >
        <Layers3 size={15} />
        {t.sample}
        <ChevronDown size={12} />
      </button>
      {exampleOpen && (
        <div className="example-menu">
          {examples.length ? (
            examples.map((ex) => (
              <button key={ex.id} onClick={() => loadExample(ex.id)}>
                <span>{language === "zh" ? ex.name_zh : ex.name_en}</span>
                {ex.count != null && (
                  <small>
                    {ex.count} {t.instances}
                  </small>
                )}
              </button>
            ))
          ) : (
            <div className="menu-empty">
              {connected
                ? language === "zh"
                  ? "尚无本地真实扫描样例"
                  : "No local scan examples"
                : t.offline}
              {connected ? (
                <button onClick={() => openUpload()}>{t.upload}</button>
              ) : (
                <button onClick={refresh}>{t.connecting}</button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
  const errorBanner = notice && (
    <div
      className={`toast ${notice.error ? "error" : "success"}`}
      role="status"
    >
      {notice.error ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
      <span>{notice.text}</span>
      <button onClick={() => setNotice(null)} aria-label={t.dismiss}>
        <X size={14} />
      </button>
    </div>
  );
  const commonNav = (
    <header className="site-header">
      <button className="logo-button" onClick={() => navigate("/")}>
        <Logo />
      </button>
      <nav>
        <button onClick={() => navigate("/docs")}>{t.docs}</button>
        {languageButton}
        <button
          data-testid="workspace-link"
          className="button primary small-button"
          onClick={() => navigate("/workspace")}
        >
          {t.workspace}
        </button>
      </nav>
    </header>
  );
  return (
    <>
      {route === "/workspace" ? (
        <div
          className={`workspace ${focusMode ? "focus-mode" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrop(true);
          }}
        >
          <header className="workspace-header">
            <button
              className="logo-button"
              title={t.back}
              onClick={() => navigate("/")}
            >
              <Logo small />
            </button>
            <span className="header-divider" />
            <span className="workspace-label">
              {language === "zh" ? "三维分析工作台" : "3D WORKSPACE"}
            </span>
            <div className="workspace-actions">
              {exampleMenu}
              <button className="button subtle" onClick={() => openUpload()}>
                <Upload size={15} />
                {t.upload}
              </button>
              <button
                data-testid="export-result"
                className="button primary"
                disabled={!scene}
                onClick={() => {
                  if (scene)
                    window.location.href = api.exportURL(scene.id, selected);
                }}
              >
                <Download size={14} />
                {t.export}
              </button>
              <span className="header-divider" />
              {languageButton}
              <button
                className="icon-button"
                aria-label={t.docs}
                onClick={() => navigate("/docs")}
              >
                <CircleHelp size={18} />
              </button>
            </div>
          </header>
          <div className="workspace-body">
            <aside className="scene-sidebar">
              <nav
                className="module-nav"
                aria-label={
                  language === "zh" ? "工作台功能" : "Workspace tools"
                }
              >
                {modules.map(({ key, label, icon: Icon, detail }) => (
                  <button
                    key={key}
                    data-testid={`tool-${key}`}
                    className={`module-nav-button ${tab === key ? "active" : ""}`}
                    aria-label={label}
                    aria-current={tab === key ? "page" : undefined}
                    title={detail}
                    onClick={() => setTab(key)}
                  >
                    <Icon size={17} strokeWidth={1.6} />
                    <span>{label}</span>
                    {["measure", "sections", "prediction"].includes(key) ? (
                      <LockKeyhole size={11} aria-hidden />
                    ) : (
                      <ChevronRight size={12} aria-hidden />
                    )}
                  </button>
                ))}
              </nav>
              <div className="sidebar-heading">
                <span>{t.scene}</span>
                <span className="tiny-pill">{t.capacity}</span>
              </div>
              <button
                className={`scene-item ${selected === null ? "selected" : ""}`}
                onClick={() => select(null)}
              >
                <span className="scene-icon">
                  <Layers3 size={17} />
                </span>
                <span>
                  <strong>{scene?.name || t.untitled}</strong>
                  <small>
                    {scene
                      ? `${scene.point_count.toLocaleString()} ${t.pointCount}`
                      : t.empty}
                  </small>
                </span>
                {selected === null && <span className="selection-dot" />}
              </button>
              <div className="scene-list-tools">
                <Search size={13} />
                <input
                  data-testid="instance-search"
                  aria-label={language === "zh" ? "搜索羊只" : "Search animals"}
                  placeholder={
                    language === "zh" ? "搜索羊只编号" : "Search animal ID"
                  }
                  value={instanceSearch}
                  onChange={(event) => setInstanceSearch(event.target.value)}
                />
                {instanceSearch && (
                  <button
                    aria-label={language === "zh" ? "清空搜索" : "Clear search"}
                    onClick={() => setInstanceSearch("")}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              <div className="list-heading">
                <span>{t.goat}</span>
                <div className="list-actions">
                  <span>
                    {filteredInstances.length}
                    {instanceSearch ? ` / ${scene?.instances.length || 0}` : ""}
                  </span>
                  <button
                    disabled={!scene?.instances.length}
                    aria-label={
                      language === "zh" ? "显示全部羊只" : "Show all animals"
                    }
                    title={
                      language === "zh" ? "显示全部羊只" : "Show all animals"
                    }
                    onClick={() => setHidden(new Set())}
                  >
                    <Eye size={13} />
                  </button>
                  <button
                    disabled={!scene?.instances.length}
                    aria-label={
                      language === "zh" ? "隐藏全部羊只" : "Hide all animals"
                    }
                    title={
                      language === "zh" ? "隐藏全部羊只" : "Hide all animals"
                    }
                    onClick={() =>
                      setHidden(
                        new Set(
                          scene?.instances.map((instance) => instance.id),
                        ),
                      )
                    }
                  >
                    <EyeOff size={13} />
                  </button>
                </div>
              </div>
              <div className="instance-list">
                {scene?.instances.length ? (
                  filteredInstances.map((i) => (
                    <div
                      className={`instance-item ${selected === i.id ? "selected" : ""}`}
                      key={i.id}
                    >
                      <button
                        data-testid={`instance-${i.id}`}
                        className="instance-select"
                        onClick={() => select(i.id)}
                      >
                        <i
                          className="instance-colour"
                          style={{
                            background: palette[(i.id - 1) % palette.length],
                          }}
                        />
                        <span>
                          <strong>
                            {language === "zh" ? "羊只" : "Goat"}{" "}
                            {String(i.id).padStart(2, "0")}
                          </strong>
                          <small>
                            {i.point_count.toLocaleString()} {t.pointCount}
                          </small>
                        </span>
                      </button>
                      <button
                        className="visibility-button"
                        aria-label={hidden.has(i.id) ? t.show : t.hide}
                        onClick={() =>
                          setHidden((old) => {
                            const next = new Set(old);
                            if (next.has(i.id)) next.delete(i.id);
                            else next.add(i.id);
                            return next;
                          })
                        }
                      >
                        {hidden.has(i.id) ? (
                          <EyeOff size={14} />
                        ) : (
                          <Eye size={14} />
                        )}
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="empty-individuals">
                    <Box size={26} strokeWidth={1.1} />
                    <strong>{t.noInstances}</strong>
                    <p>{t.noInstancesDesc}</p>
                  </div>
                )}
              </div>
              {!!scene?.instances.length && filteredInstances.length === 0 && (
                <p className="instance-search-empty">
                  {language === "zh"
                    ? "未找到匹配的羊只"
                    : "No matching animals"}
                </p>
              )}
              <div className="selection-navigation">
                <button
                  data-testid="previous-instance"
                  disabled={!scene?.instances.length}
                  onClick={() => stepInstance(-1)}
                  aria-label={
                    language === "zh" ? "上一只羊" : "Previous animal"
                  }
                >
                  <ChevronLeft size={15} />
                </button>
                <span>
                  {selected
                    ? `${String(selected).padStart(2, "0")} / ${scene?.instances.length || 0}`
                    : language === "zh"
                      ? "逐只查看"
                      : "Browse animals"}
                </span>
                <button
                  data-testid="next-instance"
                  disabled={!scene?.instances.length}
                  onClick={() => stepInstance(1)}
                  aria-label={language === "zh" ? "下一只羊" : "Next animal"}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
              <div className="sidebar-bottom">
                <span
                  className={`connection-dot ${connected ? "online" : ""}`}
                />
                <span>{connected ? t.ready : t.offline}</span>
                <button onClick={refresh} title={t.connecting} disabled={busy}>
                  <RefreshCw size={13} className={busy ? "spin" : ""} />
                </button>
              </div>
            </aside>
            <main className="canvas-column" ref={canvasColumn}>
              <div className="canvas-heading">
                <div className="breadcrumb">
                  <span>{t.scene}</span>
                  <span>/</span>
                  <strong>
                    {selected
                      ? `${language === "zh" ? "羊只" : "Goat"} ${String(selected).padStart(2, "0")}`
                      : t.allScene}
                  </strong>
                </div>
                <div className="canvas-quick-actions">
                  <button
                    data-testid="capture-view-quick"
                    aria-label={
                      language === "zh" ? "保存当前视图" : "Save current view"
                    }
                    title={
                      language === "zh" ? "保存当前视图" : "Save current view"
                    }
                    onClick={() => viewerController.current?.snapshot()}
                  >
                    <Camera size={15} />
                  </button>
                  <button
                    data-testid="focus-mode"
                    aria-label={
                      language === "zh"
                        ? focusMode
                          ? "退出专注模式"
                          : "专注模式"
                        : focusMode
                          ? "Exit focus mode"
                          : "Focus mode"
                    }
                    aria-pressed={focusMode}
                    title={
                      language === "zh"
                        ? "专注模式 · Esc退出"
                        : "Focus mode · Esc to exit"
                    }
                    onClick={() => setFocusMode(!focusMode)}
                  >
                    {focusMode ? (
                      <Minimize2 size={15} />
                    ) : (
                      <Maximize2 size={15} />
                    )}
                  </button>
                </div>
                <div className="display-mode">
                  <button
                    className={displayMode === "neutral" ? "active" : ""}
                    onClick={() => setDisplayMode("neutral")}
                  >
                    {t.original}
                  </button>
                  <button
                    data-testid="source-colours"
                    className={displayMode === "source" ? "active" : ""}
                    onClick={() => setDisplayMode("source")}
                  >
                    {language === "zh" ? "原色" : "RGB"}
                  </button>
                  <button
                    className={displayMode === "instances" ? "active" : ""}
                    disabled={!scene?.instances.length}
                    onClick={() => setDisplayMode("instances")}
                  >
                    {t.segmented}
                  </button>
                </div>
              </div>
              <div
                className={`canvas-inner ${compare && stageCloud ? "comparison" : ""}`}
              >
                {compare && stageCloud && (
                  <div className="comparison-pane">
                    <span className="comparison-title">{t.observed}</span>
                    <PointViewer
                      maxPoints={previewLimit}
                      showGrid={showGrid}
                      showAxes={showAxes}
                      showBounds={showBounds}
                      background={viewerBackground}
                      projection={projection}
                      cloud={
                        selected ? instanceClouds[selected] || null : cloud
                      }
                      language={language}
                      pointSize={pointSize}
                      colourMode="neutral"
                      bounds={selectedInstance?.bounds || scene?.bounds}
                      fitKey={`${scene?.id}-${selected}`}
                      sync={{
                        id: "observed",
                        channel: cameraSync,
                      }}
                    />
                  </div>
                )}
                <div className="main-viewport-wrap">
                  {compare && stageCloud && (
                    <span className="comparison-title">
                      {stage === "parts" ? t.parts : t.completed}
                    </span>
                  )}
                  <PointViewer
                    controllerRef={viewerController}
                    showGrid={showGrid}
                    showAxes={showAxes}
                    showBounds={showBounds}
                    background={viewerBackground}
                    projection={projection}
                    maxPoints={previewLimit}
                    cloud={compare && stageCloud ? stageCloud : viewed}
                    sync={
                      compare
                        ? {
                            id: "result",
                            channel: cameraSync,
                          }
                        : undefined
                    }
                    language={language}
                    pointSize={pointSize}
                    bounds={selectedInstance?.bounds || scene?.bounds}
                    fitKey={`${scene?.id}-${selected}`}
                    colourMode={
                      stage === "parts"
                        ? "parts"
                        : displayMode === "height"
                          ? "height"
                          : displayMode === "neutral"
                            ? "neutral"
                            : "source"
                    }
                    hiddenPoints={hiddenPoints}
                    loading={busy || instanceLoading}
                  />
                </div>
                <div className="viewport-hud" aria-hidden="true">
                  <span className="hud-stat">
                    <i className="hud-dot" />
                    {stage === "observed"
                      ? t.observed
                      : stage === "completed"
                        ? t.completed
                        : t.parts}
                  </span>
                  <span className="hud-stat">
                    {projection === "perspective"
                      ? language === "zh"
                        ? "透视"
                        : "Perspective"
                      : language === "zh"
                        ? "正交"
                        : "Orthographic"}
                  </span>
                  <span className="hud-stat">
                    {language === "zh" ? "预览上限" : "Preview limit"}{" "}
                    {Math.min(
                      viewed?.positions.length || 0,
                      previewLimit,
                    ).toLocaleString()}
                  </span>
                </div>
                {displayMode === "height" && stage !== "parts" && (
                  <div
                    className="height-legend"
                    aria-label={
                      language === "zh"
                        ? "相对高度图例"
                        : "Relative height legend"
                    }
                  >
                    <span>{language === "zh" ? "相对高度" : "Relative Z"}</span>
                    <strong>{language === "zh" ? "高" : "High"}</strong>
                    <i />
                    <small>{language === "zh" ? "低" : "Low"}</small>
                  </div>
                )}
                {(tab === "measure" || tab === "sections") &&
                  showSectionReference && (
                    <SectionReferenceCard
                      language={language}
                      onClose={() => setShowSectionReference(false)}
                      openGallery={() => setReferenceGalleryOpen(true)}
                    />
                  )}
                {!connected && (
                  <div className="offline-notice">
                    <Cable size={16} />
                    <div>
                      <strong>{t.offline}</strong>
                      <p>{t.offlineDesc}</p>
                    </div>
                    <button onClick={refresh}>
                      <RefreshCw size={14} />
                    </button>
                  </div>
                )}
              </div>
              <div className="canvas-controlbar">
                <label
                  className="preview-density-control"
                  title={
                    language === "zh"
                      ? "仅调整预览；分割、补全与导出仍使用原始完整点云"
                      : "Display only; processing and export retain the full source cloud"
                  }
                >
                  <span>{language === "zh" ? "预览" : "Preview"}</span>
                  <select
                    data-testid="preview-density"
                    aria-label={
                      language === "zh" ? "预览精度" : "Preview detail"
                    }
                    value={previewLimit}
                    onChange={(event) =>
                      setPreviewLimit(Number(event.target.value))
                    }
                  >
                    <option value={40000}>
                      {language === "zh" ? "流畅 (4万点)" : "Smooth (40k)"}
                    </option>
                    <option value={80000}>
                      {language === "zh" ? "均衡 (8万点)" : "Balanced (80k)"}
                    </option>
                    <option value={160000}>
                      {language === "zh" ? "细节 (16万点)" : "Detail (160k)"}
                    </option>
                  </select>
                </label>
                <div>
                  <CircleDot size={14} />
                  <span>{t.pointSize}</span>
                  <input
                    aria-label={t.pointSize}
                    type="range"
                    min="0.005"
                    max="0.04"
                    step="0.001"
                    value={pointSize}
                    onChange={(e) => setPointSize(Number(e.target.value))}
                  />
                </div>
                <label className="ground-display-control">
                  <input
                    type="checkbox"
                    checked={showGround}
                    onChange={(e) => setShowGround(e.target.checked)}
                  />
                  {t.groundLayer}
                </label>
                <div>
                  <span className="mini-swatch" />
                  {stage === "completed" ? t.generatedSource : t.rawSource}
                </div>
                <span>
                  {viewed?.sampled
                    ? t.sampled
                    : scene?.kind === "local_scan"
                      ? t.realScan
                      : t.metric}
                </span>
              </div>
              {scene?.instances.length ? (
                <div className="goat-filmstrip">
                  <button
                    className={`filmstrip-all ${selected === null ? "active" : ""}`}
                    onClick={() => select(null)}
                  >
                    <Layers3 size={19} />
                    <span>{t.allScene}</span>
                  </button>
                  {scene.instances.map((i) => (
                    <button
                      key={i.id}
                      className={`filmstrip-item ${selected === i.id ? "active" : ""}`}
                      onClick={() => select(i.id)}
                    >
                      <i
                        style={{
                          background: palette[(i.id - 1) % palette.length],
                        }}
                      />
                      <span>
                        {language === "zh" ? "羊只" : "Goat"}{" "}
                        {String(i.id).padStart(2, "0")}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </main>
            <aside className="process-sidebar properties-panel">
              <div className="inspector-heading">
                <ActiveModuleIcon size={18} strokeWidth={1.5} />
                <div>
                  <h2>{activeModule.label}</h2>
                  <p>{activeModule.detail}</p>
                </div>
              </div>
              <div className="inspector-target">
                <span>{language === "zh" ? "当前对象" : "Target"}</span>
                <strong>
                  {selected
                    ? `${language === "zh" ? "羊只" : "Goat"} ${String(selected).padStart(2, "0")}`
                    : t.allScene}
                </strong>
              </div>
              <div className="process-content">
                {tab === "display" ? (
                  <div className="display-settings" data-testid="display-panel">
                    <div className="control-section">
                      <div className="section-label">
                        {language === "zh" ? "投影方式" : "Projection"}
                      </div>
                      <div className="segmented-control">
                        {(["perspective", "orthographic"] as const).map(
                          (value) => (
                            <button
                              key={value}
                              data-testid={`projection-${value}`}
                              className={projection === value ? "active" : ""}
                              aria-pressed={projection === value}
                              onClick={() => setProjection(value)}
                            >
                              {value === "perspective"
                                ? language === "zh"
                                  ? "透视"
                                  : "Perspective"
                                : language === "zh"
                                  ? "正交"
                                  : "Orthographic"}
                            </button>
                          ),
                        )}
                      </div>
                      <p className="setting-hint">
                        {language === "zh"
                          ? "正交视图便于观察轮廓与各部位的空间关系。"
                          : "Use orthographic projection to inspect outlines and spatial relationships."}
                      </p>
                    </div>
                    <div className="control-section">
                      <div className="section-label">
                        {language === "zh" ? "视窗背景" : "Background"}
                      </div>
                      <div className="segmented-control">
                        {(["light", "dark"] as const).map((value) => (
                          <button
                            key={value}
                            data-testid={`background-${value}`}
                            className={
                              viewerBackground === value ? "active" : ""
                            }
                            aria-pressed={viewerBackground === value}
                            onClick={() => setViewerBackground(value)}
                          >
                            {value === "light"
                              ? language === "zh"
                                ? "浅色"
                                : "Light"
                              : language === "zh"
                                ? "深色"
                                : "Dark"}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="control-section">
                      <div className="section-label">
                        {language === "zh" ? "辅助图层" : "Guide layers"}
                      </div>
                      <SettingSwitch
                        label={language === "zh" ? "地面网格" : "Ground grid"}
                        checked={showGrid}
                        onChange={setShowGrid}
                        testId="toggle-grid"
                      />
                      <SettingSwitch
                        label={language === "zh" ? "XYZ坐标轴" : "XYZ axes"}
                        checked={showAxes}
                        onChange={setShowAxes}
                        testId="toggle-axes"
                      />
                      <SettingSwitch
                        label={
                          language === "zh" ? "外接范围框" : "Bounding box"
                        }
                        checked={showBounds}
                        onChange={setShowBounds}
                        testId="toggle-bounds"
                      />
                      <SettingSwitch
                        label={t.groundLayer}
                        checked={showGround}
                        onChange={setShowGround}
                        testId="toggle-ground"
                      />
                      <p className="setting-hint">
                        {language === "zh"
                          ? "外接框仅显示空间范围，不代表体尺。"
                          : "The box shows spatial extent; it is not a body measurement."}
                      </p>
                    </div>
                    <div className="control-section">
                      <div className="section-label">
                        {language === "zh" ? "点云显示" : "Point appearance"}
                      </div>
                      <div className="setting-row">
                        <label htmlFor="detail-panel">
                          {language === "zh" ? "预览精度" : "Preview detail"}
                        </label>
                        <select
                          id="detail-panel"
                          value={previewLimit}
                          onChange={(event) =>
                            setPreviewLimit(Number(event.target.value))
                          }
                        >
                          <option value={40000}>
                            {language === "zh" ? "流畅 · 4万" : "Smooth · 40k"}
                          </option>
                          <option value={80000}>
                            {language === "zh"
                              ? "均衡 · 8万"
                              : "Balanced · 80k"}
                          </option>
                          <option value={160000}>
                            {language === "zh"
                              ? "细节 · 16万"
                              : "Detail · 160k"}
                          </option>
                        </select>
                      </div>
                      <div className="setting-row">
                        <label htmlFor="size-panel">{t.pointSize}</label>
                        <input
                          id="size-panel"
                          type="range"
                          min="0.005"
                          max="0.04"
                          step="0.001"
                          value={pointSize}
                          onChange={(event) =>
                            setPointSize(Number(event.target.value))
                          }
                        />
                      </div>
                      <div className="setting-row">
                        <label htmlFor="colour-panel">
                          {language === "zh" ? "着色" : "Colour"}
                        </label>
                        <select
                          id="colour-panel"
                          value={displayMode}
                          onChange={(event) =>
                            setDisplayMode(event.target.value)
                          }
                        >
                          <option value="neutral">{t.original}</option>
                          <option value="source">
                            {language === "zh" ? "原始RGB" : "Source RGB"}
                          </option>
                          <option value="height">
                            {language === "zh" ? "高度" : "Height"}
                          </option>
                          <option
                            value="instances"
                            disabled={!scene?.instances.length}
                          >
                            {t.segmented}
                          </option>
                        </select>
                      </div>
                      <p className="setting-hint">
                        {language === "zh"
                          ? "移动时自动降低显示密度，处理与导出使用完整点云。"
                          : "Navigation uses a lighter preview. Processing and export retain the complete cloud."}
                      </p>
                    </div>
                    <div className="view-action-grid">
                      <button
                        className="button subtle"
                        data-testid="capture-view"
                        onClick={() => viewerController.current?.snapshot()}
                      >
                        <Camera size={15} />
                        {language === "zh" ? "保存视图" : "Save image"}
                      </button>
                      <button
                        className="button subtle"
                        onClick={() => viewerController.current?.fit()}
                      >
                        <Focus size={15} />
                        {language === "zh" ? "适应窗口" : "Fit view"}
                      </button>
                      <button
                        className="button subtle"
                        data-testid="fullscreen-view"
                        onClick={toggleFullscreen}
                      >
                        <Maximize2 size={15} />
                        {language === "zh" ? "全屏查看" : "Fullscreen"}
                      </button>
                      <button
                        className="button subtle"
                        onClick={() => {
                          setShowGrid(true);
                          setShowAxes(false);
                          setShowBounds(false);
                          setViewerBackground("light");
                          setProjection("perspective");
                          setPointSize(0.014);
                          setDisplayMode("neutral");
                          setPreviewLimit(40000);
                        }}
                      >
                        <RotateCcw size={15} />
                        {language === "zh" ? "重置显示" : "Reset display"}
                      </button>
                      <button
                        className="button subtle"
                        data-testid="capture-transparent"
                        onClick={() =>
                          viewerController.current?.snapshot({
                            transparent: true,
                          })
                        }
                      >
                        <Camera size={15} />
                        {language === "zh" ? "透明背景PNG" : "Transparent PNG"}
                      </button>
                    </div>
                  </div>
                ) : tab === "scene" ? (
                  <div className="scene-overview" data-testid="scene-panel">
                    <h2>{scene?.name || t.untitled}</h2>
                    <p className="panel-desc">
                      {language === "zh"
                        ? "选择单羊后，右侧功能将作用于该个体。"
                        : "Choose an animal to make it the target of individual tools."}
                    </p>
                    <div className="data-summary-grid">
                      <div>
                        <span>{t.pointCount}</span>
                        <strong>
                          {scene?.point_count.toLocaleString() || "—"}
                        </strong>
                      </div>
                      <div>
                        <span>{t.objects}</span>
                        <strong>{scene?.instances.length || 0}</strong>
                      </div>
                    </div>
                    <div className="detail-list">
                      <div>
                        <span>{language === "zh" ? "数据类型" : "Source"}</span>
                        <strong>
                          {scene?.kind === "local_scan"
                            ? t.realScan
                            : language === "zh"
                              ? "上传点云"
                              : "Uploaded cloud"}
                        </strong>
                      </div>
                      <div>
                        <span>
                          {language === "zh" ? "处理坐标" : "Processing frame"}
                        </span>
                        <strong>m · Z ↑</strong>
                      </div>
                      <div>
                        <span>
                          {language === "zh" ? "已隐藏羊只" : "Hidden animals"}
                        </span>
                        <strong>{hidden.size}</strong>
                      </div>
                      <div>
                        <span>
                          {language === "zh"
                            ? "模型已配置"
                            : "Models available"}
                        </span>
                        <strong>
                          {
                            models.filter(
                              (model) => model.status === "available",
                            ).length
                          }{" "}
                          / {models.length || 2}
                        </strong>
                      </div>
                    </div>
                    <button
                      className="button primary full"
                      onClick={() => setTab("instance")}
                    >
                      <ScanLine size={15} />
                      {language === "zh" ? "进入实例分割" : "Open separation"}
                    </button>
                    <button
                      className="button subtle full"
                      onClick={() => setTab("display")}
                    >
                      <SlidersHorizontal size={15} />
                      {language === "zh"
                        ? "调整可视化"
                        : "Adjust visualization"}
                    </button>
                    {scene?.kind === "local_scan" && (
                      <p className="small-note">
                        {language === "zh"
                          ? "本地扫描示例由单羊扫描组合摆放，并非同步采集的真实羊群。"
                          : "This local example assembles individual scans; it is not a synchronized flock capture."}
                      </p>
                    )}
                  </div>
                ) : tab === "instance" ? (
                  <>
                    <h2>{t.instanceTitle}</h2>
                    <p className="panel-desc">{t.instanceDesc}</p>
                    <div className="algorithm-label">
                      {language === "zh" ? "基础几何模式" : "GEOMETRY MODE"}
                    </div>
                    <label className="toggle-row">
                      <span>{t.ground}</span>
                      <button
                        className={`toggle ${removeGround ? "checked" : ""}`}
                        role="switch"
                        aria-checked={removeGround}
                        onClick={() => setRemoveGround(!removeGround)}
                      >
                        <i />
                      </button>
                    </label>
                    <label className="number-field">
                      <span>
                        {t.radius}
                        <small>m</small>
                      </span>
                      <input
                        type="number"
                        min=".01"
                        max=".5"
                        step=".01"
                        value={eps}
                        onChange={(e) => setEps(Number(e.target.value))}
                      />
                    </label>
                    <label className="number-field">
                      <span>{t.minPoints}</span>
                      <input
                        type="number"
                        min="2"
                        max="100"
                        value={minPoints}
                        onChange={(e) => setMinPoints(Number(e.target.value))}
                      />
                    </label>
                    <button
                      data-testid="run-seg"
                      className="button primary full"
                      disabled={!scene || busy || isWorking || !connected}
                      onClick={() =>
                        scene &&
                        runJob(() =>
                          api.segment(scene.id, {
                            remove_ground: removeGround,
                            eps,
                            min_points: minPoints,
                          }),
                        )
                      }
                    >
                      {isWorking ? (
                        <Loader2 size={15} className="spin" />
                      ) : (
                        <ScanLine size={15} />
                      )}{" "}
                      {t.runSeg}
                    </button>
                    <p className="small-note">{t.segNote}</p>
                    {scene?.quality_flags
                      .filter((flag) =>
                        [
                          "ground_not_found",
                          "unassigned_points_retained",
                          "single_group_contact_not_resolved",
                          "no_instances_found",
                          "no_foreground",
                        ].includes(flag),
                      )
                      .map((flag) => (
                        <div className="quality-note" key={flag}>
                          <AlertCircle size={12} />
                          <span>
                            {
                              (
                                {
                                  ground_not_found:
                                    language === "zh"
                                      ? "未找到可靠地面，已跳过去地面。"
                                      : "No reliable ground found; ground exclusion was skipped.",
                                  unassigned_points_retained:
                                    language === "zh"
                                      ? "未归属点已保留，可在原始视图查看。"
                                      : "Unassigned points were retained in the original cloud.",
                                  single_group_contact_not_resolved:
                                    language === "zh"
                                      ? "当前只有一个空间簇；接触的羊可能尚未分开。"
                                      : "One spatial group found. Touching animals may remain merged.",
                                  no_instances_found:
                                    language === "zh"
                                      ? "当前参数未找到有效个体，可调整后重试。"
                                      : "No valid candidates found. Adjust parameters and retry.",
                                  no_foreground:
                                    language === "zh"
                                      ? "去地面后没有剩余前景。"
                                      : "No foreground remains after ground exclusion.",
                                } as Record<string, string>
                              )[flag]
                            }
                          </span>
                        </div>
                      ))}
                    <div className="panel-divider" />
                    <div className="info-pair">
                      <span>{t.objects}</span>
                      <strong>{scene?.instances.length || "—"}</strong>
                    </div>
                    <div className="info-pair">
                      <span>{t.pointCount}</span>
                      <strong>
                        {scene?.point_count.toLocaleString() || "—"}
                      </strong>
                    </div>
                  </>
                ) : tab === "completion" || tab === "parts" ? (
                  <>
                    <h2>
                      {tab === "completion" ? t.completionTitle : t.partsTitle}
                    </h2>
                    <p className="panel-desc">
                      {tab === "completion" ? t.completionDesc : t.partsDesc}
                    </p>
                    {!selected ? (
                      <div className="select-prompt">
                        <MousePointer2 size={24} strokeWidth={1.2} />
                        <strong>{t.choose}</strong>
                        <p>{t.chooseDesc}</p>
                      </div>
                    ) : (
                      <>
                        <div className="selected-card">
                          <span
                            className="mini-swatch"
                            style={{
                              background:
                                palette[(selected - 1) % palette.length],
                            }}
                          />
                          <strong>
                            {language === "zh" ? "羊只" : "Goat"}{" "}
                            {String(selected).padStart(2, "0")}
                          </strong>
                          <span>
                            {selectedInstance?.point_count.toLocaleString()}
                          </span>
                        </div>
                        <div className="model-status">
                          <span className="model-status-heading">
                            <Cable size={17} />
                            {t.modelState}
                          </span>
                          <strong>
                            {models.find(
                              (m) =>
                                m.id ===
                                (tab === "completion" ? "completion" : "parts"),
                            )?.status === "available"
                              ? t.available
                              : t.notConfigured}
                          </strong>
                          <p>
                            {models.find(
                              (m) =>
                                m.id ===
                                (tab === "completion" ? "completion" : "parts"),
                            )?.status === "available"
                              ? language === "zh"
                                ? "模型已配置，将对当前个体运行真实推理。"
                                : "The model is configured. Run real inference on this individual."
                              : t.notConfiguredDesc}
                          </p>
                          <button
                            className="text-link"
                            onClick={() => navigate("/docs")}
                          >
                            {t.modelGuide}
                          </button>
                        </div>
                        {tab === "parts" && (
                          <label className="source-stage-select">
                            {language === "zh"
                              ? "分割输入"
                              : "Segmentation input"}
                            <select
                              aria-label={
                                language === "zh" ? "对应输入" : "Source input"
                              }
                              value={partSource}
                              onChange={(e) => setPartSource(e.target.value)}
                            >
                              <option value="observed">{t.observed}</option>
                              {selectedInstance?.stages.completed && (
                                <option value="completed">{t.completed}</option>
                              )}
                            </select>
                          </label>
                        )}
                        <button
                          data-testid={
                            tab === "completion"
                              ? "complete-button"
                              : "parts-button"
                          }
                          className="button primary full"
                          disabled={busy || isWorking || !connected}
                          onClick={() =>
                            scene &&
                            runJob(() =>
                              api.process(
                                scene.id,
                                selected,
                                tab === "completion" ? "complete" : "parts",
                                partSource,
                              ),
                            )
                          }
                        >
                          {tab === "completion" ? (
                            <Expand size={14} />
                          ) : (
                            <Layers3 size={14} />
                          )}{" "}
                          {tab === "completion" ? t.runCompletion : t.runParts}
                        </button>
                        <button
                          data-testid="import-result"
                          className="button subtle full import-result-button"
                          onClick={() => {
                            setPendingFile(null);
                            setResultStage(
                              tab === "parts" ? "parts" : "completed",
                            );
                            setResultOpen(true);
                          }}
                        >
                          <Upload size={13} />
                          {t.importResults}
                        </button>
                        {(selectedInstance?.stages.completed ||
                          selectedInstance?.stages.parts) && (
                          <div className="result-switch">
                            <button
                              className={stage === "observed" ? "active" : ""}
                              onClick={() => setStage("observed")}
                            >
                              {t.observed}
                            </button>
                            {selectedInstance.stages.completed && (
                              <button
                                className={
                                  stage === "completed" ? "active" : ""
                                }
                                onClick={() => setStage("completed")}
                              >
                                {t.completed}
                              </button>
                            )}
                            {selectedInstance.stages.parts && (
                              <button
                                className={stage === "parts" ? "active" : ""}
                                onClick={() => setStage("parts")}
                              >
                                {t.parts}
                              </button>
                            )}
                          </div>
                        )}
                        {stage === "completed" && (
                          <>
                            <label className="checkbox-row">
                              <input
                                type="checkbox"
                                checked={compare}
                                onChange={(e) => setCompare(e.target.checked)}
                              />
                              {language === "zh"
                                ? "原始 / 结果分屏"
                                : "Observed / result comparison"}
                            </label>
                            <label className="checkbox-row">
                              <input
                                type="checkbox"
                                checked={overlay}
                                onChange={(e) => setOverlay(e.target.checked)}
                              />
                              {language === "zh"
                                ? "叠加原始观测"
                                : "Overlay observed points"}
                            </label>
                          </>
                        )}
                        {tab === "parts" && (
                          <>
                            <div className="part-legend">
                              {[
                                t.unknown,
                                t.head,
                                t.chest,
                                t.abdomen,
                                t.rump,
                                ...(stageCloud?.part_ids?.some((id) => id > 5)
                                  ? [1, 2, 3, 4].map((n) =>
                                      language === "zh"
                                        ? `腿组 ${n}`
                                        : `Leg slot ${n}`,
                                    )
                                  : [t.legs]),
                              ].map((name, i) => (
                                <span key={name}>
                                  <i
                                    style={{
                                      background: [
                                        "#929898",
                                        "#c46947",
                                        "#c7a152",
                                        "#409185",
                                        "#5e7bae",
                                        "#9c6ba6",
                                        "#759654",
                                        "#73579e",
                                        "#875c38",
                                      ][i],
                                    }}
                                  />
                                  {name}
                                </span>
                              ))}
                            </div>
                            <p className="small-note">{t.introParts}</p>
                          </>
                        )}
                      </>
                    )}
                  </>
                ) : tab === "sections" ? (
                  <SectionPanel
                    language={language}
                    kind={sectionKind}
                    setKind={setSectionKind}
                    position={sectionPosition}
                    setPosition={setSectionPosition}
                    thickness={sectionThickness}
                    setThickness={setSectionThickness}
                    showReference={showSectionReference}
                    toggleReference={() =>
                      setShowSectionReference((value) => !value)
                    }
                    openGallery={() => setReferenceGalleryOpen(true)}
                  />
                ) : tab === "prediction" ? (
                  <PredictionPanel
                    language={language}
                    selected={selected}
                    onMeasurements={() => setTab("measure")}
                  />
                ) : (
                  <MeasurementPanel
                    language={language}
                    onSections={() => {
                      setShowSectionReference(true);
                      setTab("sections");
                    }}
                    onPrediction={() => setTab("prediction")}
                  />
                )}
              </div>
              <div className="panel-footer">
                <BookOpen size={14} />
                <button onClick={() => navigate("/docs")}>{t.docs}</button>
                <ArrowUpRight size={13} />
              </div>
            </aside>
          </div>
          <footer className="workspace-status">
            <span>
              <span className={`connection-dot ${connected ? "online" : ""}`} />
              {connected ? "Goat3D Analysis Service" : t.offline}
            </span>
            {job ? (
              <span className={`job-status ${job.status}`}>
                <span>
                  {t.job}:{" "}
                  {(
                    {
                      queued: t.queued,
                      running: t.running,
                      completed: t.done,
                      failed: t.failed,
                      cancelled: t.cancelled,
                    } as Record<string, string>
                  )[job.status] || job.status}
                </span>
                {isWorking && (
                  <>
                    <progress max={1} value={job.progress} />
                    <button
                      onClick={async () => {
                        try {
                          setJob(await api.cancel(job.id));
                        } catch (e) {
                          alertError(e);
                        }
                      }}
                    >
                      {t.cancel}
                    </button>
                  </>
                )}
              </span>
            ) : (
              <span>
                {t.metric} · Z ↑ · {t.capacity}
              </span>
            )}
            <button onClick={() => navigate("/docs")}>
              <CircleHelp size={12} />
              {language === "zh" ? "操作帮助" : "Controls"}
            </button>
          </footer>
          {drop && (
            <div
              className="drop-overlay"
              onDragOver={(e) => e.preventDefault()}
              onDragLeave={() => setDrop(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrop(false);
                if (e.dataTransfer.files[0])
                  openUpload(e.dataTransfer.files[0]);
              }}
            >
              <FileUp size={38} />
              <h2>{t.drop}</h2>
              <p>{t.dropDesc}</p>
            </div>
          )}
        </div>
      ) : route === "/docs" ? (
        <div className="site docs-page">
          {commonNav}
          <main className="guide-main">
            <h1>{t.guideTitle}</h1>
            <p className="guide-subtitle">{t.guideSub}</p>
            <div className="guide-layout">
              <aside>
                <a href="#import">01 {t.guide1}</a>
                <a href="#separate">02 {t.guide2}</a>
                <a href="#models">03 {t.guide3}</a>
                <a href="#export">04 {t.guide4}</a>
                <a href="#controls">05 {t.guide5}</a>
              </aside>
              <article>
                {[t.guide1, t.guide2, t.guide3, t.guide4, t.guide5].map(
                  (title, i) => (
                    <section
                      id={
                        ["import", "separate", "models", "export", "controls"][
                          i
                        ]
                      }
                      key={title}
                    >
                      <h2>{title}</h2>
                      <p>
                        {
                          [
                            t.guide1D,
                            t.guide2D,
                            t.guide3D,
                            t.guide4D,
                            t.guide5D,
                          ][i]
                        }
                      </p>
                      {i === 2 && (
                        <div className="guide-code">{`GOAT3D_MODEL_MANIFEST=/path/to/models.json\n# ${language === "zh" ? "按模型接入指南配置 provider 与 checkpoint" : "Configure provider and checkpoint using the model integration guide"}`}</div>
                      )}
                    </section>
                  ),
                )}
                <button
                  className="button primary"
                  onClick={() => navigate("/workspace")}
                >
                  {t.workspace}
                  <ArrowRight size={15} />
                </button>
              </article>
            </div>
          </main>
          <Footer language={language} navigate={navigate} />
        </div>
      ) : (
        <div className="site">
          {commonNav}
          <main className="product-page">
            <section className="product-hero">
              <h1>
                {language === "zh" ? "羊只三维分析" : "3D analysis for goats"}
              </h1>
              <p className="product-subtitle">
                {language === "zh"
                  ? "查看多羊场景，分离个体，分析每只羊的点云。"
                  : "Explore a shared scene. Separate individuals. Work with each animal in 3D."}
              </p>
              <div className="product-actions">
                <button
                  className="button primary large"
                  onClick={() => navigate("/workspace")}
                >
                  {t.workspace}
                </button>
                <button
                  className="product-guide-link"
                  onClick={() => navigate("/docs")}
                >
                  {t.docs}
                </button>
              </div>
              <div className="product-stage">
                <PointViewer
                  maxPoints={previewLimit}
                  cloud={cloud}
                  language={language}
                  pointSize={0.011}
                  colourMode="neutral"
                  hero
                />
              </div>
              <div className="product-stage-caption">
                <span>
                  {scene?.kind === "local_scan"
                    ? t.realScan
                    : scene
                      ? language === "zh"
                        ? "上传点云"
                        : "Uploaded cloud"
                      : language === "zh"
                        ? "加载真实点云开始查看"
                        : "Load a real scan to begin"}
                </span>
                <span>
                  {(cloud?.positions.length || 0).toLocaleString()}{" "}
                  {t.pointCount}
                </span>
              </div>
            </section>
            <section className="product-about">
              <h2>
                {language === "zh"
                  ? "从场景到个体。"
                  : "From scene to individual."}
              </h2>
              <p>
                {language === "zh"
                  ? "Goat3D 将点云查看、实例分离和逐羊分析放在同一个工作空间。上传 PLY、PCD、TXT 或 XYZ，在三维视窗中检查结果，并独立导出每只羊。按场景中的实际个体数量管理，所有坐标与点的来源保持可追溯。"
                  : "Goat3D brings viewing, instance separation and per-animal analysis into one workspace. Import PLY, PCD, TXT or XYZ, inspect the result in 3D and export each individual. Individuals are managed according to the scene, with coordinates and point provenance retained."}
              </p>
            </section>
            <section className="product-workflow" id="workflow">
              <details>
                <summary>
                  <span>{language === "zh" ? "工作流程" : "How it works"}</span>
                  <ChevronDown size={18} />
                </summary>
                <div className="workflow-text">
                  <div>
                    <h3>
                      {language === "zh" ? "场景查看" : "Explore the scene"}
                    </h3>
                    <p>
                      {language === "zh"
                        ? "导入点云，确认单位与向上轴。旋转、平移或切换标准视角，检查原始观测。"
                        : "Import a cloud and confirm units and the up axis. Orbit, pan or choose a standard view to inspect the observations."}
                    </p>
                  </div>
                  <div>
                    <h3>
                      {language === "zh" ? "个体分离" : "Separate individuals"}
                    </h3>
                    <p>
                      {language === "zh"
                        ? "运行几何分割，选择并检查每个候选。个体之间颜色区分，原始点始终保留。"
                        : "Run geometry-based separation, then select and inspect each candidate. Colours distinguish individuals while original points are retained."}
                    </p>
                  </div>
                  <div>
                    <h3>
                      {language === "zh" ? "逐羊分析" : "Analyse one animal"}
                    </h3>
                    <p>
                      {language === "zh"
                        ? "配置模型后进行补全或部位分割。以联动视角比较结果，导出点云和元数据。"
                        : "Connect a model for completion or part segmentation. Compare results with linked views and export clouds with metadata."}
                    </p>
                  </div>
                </div>
              </details>
            </section>
            <section className="product-models">
              <h2>{language === "zh" ? "当前功能" : "Available functions"}</h2>
              <div className="capability-row">
                <span>
                  {language === "zh"
                    ? "点云查看与基础实例分割"
                    : "Viewing and geometry separation"}
                </span>
                <span>{language === "zh" ? "可直接运行" : "Ready to use"}</span>
              </div>
              <div className="capability-row">
                <span>
                  {language === "zh" ? "点云补全" : "Shape completion"}
                </span>
                <span>
                  {models.find((m) => m.id === "completion")?.status ===
                  "available"
                    ? t.available
                    : language === "zh"
                      ? "需配置检查点"
                      : "Checkpoint required"}
                </span>
              </div>
              <div className="capability-row">
                <span>
                  {language === "zh"
                    ? "身体部位分割"
                    : "Body part segmentation"}
                </span>
                <span>
                  {models.find((m) => m.id === "parts")?.status === "available"
                    ? t.available
                    : language === "zh"
                      ? "需配置检查点"
                      : "Checkpoint required"}
                </span>
              </div>
              <div className="capability-row">
                <span>
                  {language === "zh"
                    ? "体尺与截面分析"
                    : "Measurements and cross-sections"}
                </span>
                <span>{t.future}</span>
              </div>
            </section>
            <section className="product-local">
              <div>
                <h2>
                  {language === "zh"
                    ? "在自己的环境中运行。"
                    : "Run it in your own environment."}
                </h2>
                <p>
                  {language === "zh"
                    ? "前端与分析服务可本地部署。模型通过独立接口接入，数据保存在你自己的计算机或服务器。"
                    : "Run the viewer and analysis service locally. Model providers connect independently, and data stays on your computer or server."}
                </p>
                <button
                  className="product-guide-link"
                  onClick={() => navigate("/docs")}
                >
                  {language === "zh"
                    ? "查看安装与使用说明"
                    : "Installation and usage guide"}
                </button>
              </div>
              <code>./scripts/start.sh</code>
            </section>
          </main>
          <Footer language={language} navigate={navigate} />
        </div>
      )}
      {referenceGalleryOpen && (
        <GirthGallery
          language={language}
          onClose={() => setReferenceGalleryOpen(false)}
        />
      )}
      {errorBanner}
      {resultOpen && (
        <div
          className="modal-backdrop"
          onClick={() => !busy && setResultOpen(false)}
        >
          <section
            className="upload-modal"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setResultOpen(false)}
              aria-label={t.dismiss}
            >
              <X size={19} />
            </button>
            <span className="upload-mark">
              <Upload size={24} />
            </span>
            <h2>{t.importResults}</h2>
            <p>
              {language === "zh"
                ? "导入结果应使用当前场景的米制世界坐标。部位结果需要与所选输入逐点对应，并携带 part_id。此操作仅导入文件，不执行模型推理。"
                : "Use world coordinates in metres. Part results must match the chosen input point-for-point and include part_id. Importing a file does not run model inference."}
            </p>
            <label className="source-stage-select">
              {language === "zh" ? "结果类型" : "Result type"}
              <select
                aria-label={language === "zh" ? "结果类型" : "Result type"}
                value={resultStage}
                onChange={(e) =>
                  setResultStage(e.target.value as "completed" | "parts")
                }
              >
                <option value="completed">{t.completed}</option>
                <option value="parts">{t.parts}</option>
              </select>
            </label>
            {resultStage === "parts" && (
              <label className="source-stage-select">
                {language === "zh" ? "对应输入" : "Source input"}
                <select
                  aria-label={language === "zh" ? "对应输入" : "Source input"}
                  value={partSource}
                  onChange={(e) => setPartSource(e.target.value)}
                >
                  <option value="observed">{t.observed}</option>
                  {selectedInstance?.stages.completed && (
                    <option value="completed">{t.completed}</option>
                  )}
                </select>
              </label>
            )}
            <button
              className="upload-drop"
              onClick={() => uploadRef.current?.click()}
            >
              <FileUp size={25} />
              <strong>{pendingFile?.name || t.file}</strong>
              <span>{t.dropDesc}</span>
            </button>
            <input
              data-testid="result-upload-input"
              type="file"
              hidden
              ref={uploadRef}
              accept=".ply,.pcd,.xyz,.txt"
              onChange={(e) => setPendingFile(e.target.files?.[0] || null)}
            />
            <div className="modal-actions">
              <button
                className="button subtle"
                onClick={() => setResultOpen(false)}
              >
                {t.cancelButton}
              </button>
              <button
                data-testid="confirm-result-import"
                className="button primary"
                disabled={!pendingFile || busy || !scene || !selected}
                onClick={async () => {
                  if (!scene || !selected || !pendingFile) return;
                  setBusy(true);
                  const id = selected;
                  try {
                    const next = await api.importResult(
                      scene.id,
                      id,
                      pendingFile,
                      resultStage,
                      partSource,
                    );
                    await acceptScene(next);
                    setSelected(id);
                    setStage(resultStage);
                    setResultOpen(false);
                    setPendingFile(null);
                    setNotice({
                      text:
                        language === "zh"
                          ? "结果已导入；未执行模型推理。"
                          : "Result imported. No inference performed.",
                    });
                  } catch (e) {
                    alertError(e);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Check size={14} />
                )}{" "}
                {language === "zh" ? "导入结果" : "Import result"}
              </button>
            </div>
          </section>
        </div>
      )}
      {uploadOpen && (
        <div
          className="modal-backdrop"
          onClick={() => !busy && setUploadOpen(false)}
        >
          <section
            className="upload-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="upload-heading"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setUploadOpen(false)}
              aria-label={t.dismiss}
            >
              <X size={19} />
            </button>
            <span className="upload-mark">
              <Upload size={24} strokeWidth={1.4} />
            </span>
            <h2 id="upload-heading">{t.uploadTitle}</h2>
            <p>{t.uploadDesc}</p>
            <button
              className={`upload-drop ${pendingFile ? "has-file" : ""}`}
              onClick={() => uploadRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                setPendingFile(e.dataTransfer.files[0] || null);
              }}
            >
              <FileUp size={28} strokeWidth={1.2} />
              <strong>{pendingFile?.name || t.file}</strong>
              <span>
                {pendingFile
                  ? `${(pendingFile.size / 1024 / 1024).toFixed(2)} MB`
                  : t.dropDesc}
              </span>
            </button>
            <input
              data-testid="upload-input"
              type="file"
              hidden
              ref={uploadRef}
              accept=".ply,.pcd,.txt,.xyz"
              onChange={(e) => setPendingFile(e.target.files?.[0] || null)}
            />
            <div className="upload-options">
              <label>
                {t.unit}
                <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                  <option value="m">m</option>
                  <option value="cm">cm</option>
                  <option value="mm">mm</option>
                </select>
              </label>
              <label>
                {t.up}
                <select value={up} onChange={(e) => setUp(e.target.value)}>
                  <option value="z">+Z</option>
                  <option value="y">+Y</option>
                  <option value="-y">−Y</option>
                </select>
              </label>
            </div>
            <div className="modal-actions">
              <button
                className="button subtle"
                disabled={busy}
                onClick={() => setUploadOpen(false)}
              >
                {t.cancelButton}
              </button>
              <button
                className="button primary"
                disabled={!pendingFile || busy}
                onClick={handleUpload}
              >
                {busy ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <ArrowRight size={15} />
                )}{" "}
                {t.load}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
class ColorHelper {
  value: number[];
  constructor(hex: string) {
    this.value = [
      parseInt(hex.slice(1, 3), 16) / 255,
      parseInt(hex.slice(3, 5), 16) / 255,
      parseInt(hex.slice(5, 7), 16) / 255,
    ];
  }
}
function Footer({
  language,
  navigate,
}: {
  language: Language;
  navigate: (p: string) => void;
}) {
  return (
    <footer className="site-footer">
      <Logo small />
      <span>{copy[language].allRights}</span>
      <button onClick={() => navigate("/docs")}>{copy[language].docs}</button>
    </footer>
  );
}
export default App;
