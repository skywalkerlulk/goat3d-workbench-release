import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
} from "@react-three/drei";
import * as THREE from "three";
import { Focus, Move, RotateCcw, ChevronUp, ArrowUpRight } from "lucide-react";
import type { Bounds, Cloud, Language } from "./types";
import { copy } from "./i18n";
import type { CameraSync } from "./cameraSync";
export type View = "reset" | "front" | "side" | "top";
export type ViewerController = {
  snapshot: (options?: { transparent?: boolean }) => void;
  fit: () => void;
  setView: (view: View) => void;
};
export type PointViewerProps = {
  cloud: Cloud | null;
  language: Language;
  pointSize?: number;
  hero?: boolean;
  bounds?: Bounds;
  fitKey?: string;
  colourMode?: "source" | "height" | "parts" | "neutral";
  hiddenPoints?: Set<number>;
  onPointPick?: (index: number) => void;
  loading?: boolean;
  sync?: CameraSync;
  maxPoints?: number;
  interactionPoints?: number;
  showGrid?: boolean;
  showAxes?: boolean;
  showBounds?: boolean;
  background?: "light" | "dark";
  projection?: "perspective" | "orthographic";
  controllerRef?: React.RefObject<ViewerController | null>;
};

// Updates draw ranges directly; camera events never rebuild buffers or React state.
function createInteractionChannel() {
  let active = false;
  let holding = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<(value: boolean) => void>();
  const set = (value: boolean) => {
    if (value === active) return;
    active = value;
    listeners.forEach((listener) => listener(active));
  };
  const settle = () => {
    clearTimeout(timer);
    if (!holding) timer = setTimeout(() => set(false), 150);
  };
  return {
    start() {
      holding = true;
      clearTimeout(timer);
      set(true);
    },
    end() {
      holding = false;
      settle();
    },
    move() {
      set(true);
      settle();
    },
    subscribe(listener: (value: boolean) => void) {
      listeners.add(listener);
      listener(active);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      clearTimeout(timer);
      listeners.clear();
    },
  };
}
type InteractionChannel = ReturnType<typeof createInteractionChannel>;

function progressiveRows(
  cloud: Cloud,
  hidden: Set<number> | undefined,
  mode: string,
  budget: number,
) {
  const groups = new Map<number, number[]>();
  for (let row = 0; row < cloud.positions.length; row++) {
    if (hidden?.has(row)) continue;
    const group =
      mode === "parts"
        ? cloud.part_ids?.[row] || 0
        : cloud.instance_ids?.[row] || 0;
    let rows = groups.get(group);
    if (!rows) {
      rows = [];
      groups.set(group, rows);
    }
    rows.push(row);
  }
  let seed = 0x6d2b79f5;
  const random = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  const buckets = [...groups.values()];
  for (const rows of buckets) {
    for (let i = rows.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const row = rows[i];
      rows[i] = rows[j];
      rows[j] = row;
    }
  }
  const count = Math.min(
    budget,
    buckets.reduce((sum, rows) => sum + rows.length, 0),
  );
  const result = new Uint32Array(count);
  const offsets = new Uint32Array(buckets.length);
  let cursor = 0;
  // Interleave shuffled groups so every prefix covers animals or body parts.
  while (cursor < count) {
    for (let group = 0; group < buckets.length && cursor < count; group++) {
      if (offsets[group] < buckets[group].length)
        result[cursor++] = buckets[group][offsets[group]++];
    }
  }
  return result;
}

function PointObject({
  cloud,
  size,
  mode,
  hidden,
  onPointPick,
  budget,
  interactionBudget,
  interaction,
  container,
  background,
}: {
  cloud: Cloud;
  background: "light" | "dark";
  size: number;
  mode: string;
  hidden?: Set<number>;
  onPointPick?: PointViewerProps["onPointPick"];
  budget: number;
  interactionBudget: number;
  interaction: InteractionChannel;
  container: React.RefObject<HTMLDivElement | null>;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const material = useRef<THREE.PointsMaterial>(null);
  useFrame(({ camera }) => {
    // Orthographic points use pixel sizes; preserve the apparent world scale.
    if (material.current)
      material.current.size =
        camera instanceof THREE.OrthographicCamera ? size * camera.zoom : size;
  });
  const built = useMemo(() => {
    const rows = progressiveRows(cloud, hidden, mode, budget);
    const xyz = new Float32Array(rows.length * 3),
      rgb = new Float32Array(rows.length * 3);
    const colour = new THREE.Color();
    const partPalette = [
      [0.55, 0.58, 0.59],
      [0.77, 0.41, 0.28],
      [0.78, 0.63, 0.32],
      [0.25, 0.57, 0.52],
      [0.37, 0.48, 0.68],
      [0.61, 0.42, 0.65],
      [0.46, 0.59, 0.33],
      [0.45, 0.34, 0.62],
      [0.53, 0.36, 0.22],
    ];
    let zmin = Infinity,
      zmax = -Infinity;
    for (const row of rows) {
      const z = cloud.positions[row][2];
      zmin = Math.min(zmin, z);
      zmax = Math.max(zmax, z);
    }
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i],
        p = cloud.positions[row];
      xyz.set(p, i * 3);
      let c = cloud.colors?.[row] || [0.22, 0.22, 0.24];
      if (mode === "neutral") {
        const lightness = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        c = [lightness, lightness, lightness];
      }
      if (mode === "height") {
        const h = Math.min(1, Math.max(0, (p[2] - zmin) / (zmax - zmin || 1)));
        c = [0.3 + 0.35 * h, 0.43 + 0.2 * h, 0.43 + 0.05 * h];
      }
      if (mode === "parts")
        c = partPalette[cloud.part_ids?.[row] || 0] || partPalette[0];
      if (background === "dark") c = c.map((value) => 0.28 + 0.72 * value);
      colour.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
      rgb.set([colour.r, colour.g, colour.b], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(xyz, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    geometry.setDrawRange(0, rows.length);
    geometry.computeBoundingSphere();
    const ids = (count: number) =>
      [
        ...new Set(
          Array.from(
            rows.subarray(0, count),
            (row) => cloud.instance_ids?.[row] || 0,
          ),
        ),
      ]
        .filter((id) => id > 0)
        .sort((a, b) => a - b)
        .join(",");
    return {
      geometry,
      rows,
      staticIds: ids(rows.length),
      movingIds: ids(Math.min(rows.length, interactionBudget)),
    };
  }, [cloud, mode, hidden, budget, interactionBudget, background]);
  useEffect(() => () => built.geometry.dispose(), [built]);
  useEffect(
    () =>
      interaction.subscribe((active) => {
        const count = active
          ? Math.min(built.rows.length, interactionBudget)
          : built.rows.length;
        built.geometry.setDrawRange(0, count);
        if (container.current) {
          container.current.dataset.renderedPoints = String(count);
          container.current.dataset.interacting = String(active);
          container.current.dataset.renderedInstanceIds = active
            ? built.movingIds
            : built.staticIds;
        }
        invalidate();
      }),
    [built, interaction, interactionBudget, container, invalidate],
  );
  const texture = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(16, 16, 15, 0, Math.PI * 2);
    ctx.fill();
    return new THREE.CanvasTexture(c);
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <points
      geometry={built.geometry}
      {...(onPointPick
        ? {
            onClick: (
              e: import("@react-three/fiber").ThreeEvent<MouseEvent>,
            ) => {
              e.stopPropagation();
              if (typeof e.index === "number") onPointPick(built.rows[e.index]);
            },
          }
        : { raycast: () => {} })}
    >
      <pointsMaterial
        ref={material}
        vertexColors
        size={size}
        sizeAttenuation
        map={texture}
        alphaTest={0.35}
        transparent={false}
      />
    </points>
  );
}

function Rig({
  bounds,
  view,
  trigger,
  container,
  sync,
  hero,
  interaction,
}: {
  bounds: Bounds;
  view: View;
  trigger: number;
  container: React.RefObject<HTMLDivElement | null>;
  sync?: CameraSync;
  hero?: boolean;
  interaction: InteractionChannel;
}) {
  const { camera, size, invalidate } = useThree();
  const controls = useRef<any>(null);
  const suppress = useRef(false),
    last = useRef("");
  useEffect(() => {
    if (!sync) return;
    return sync.channel.subscribe((value) => {
      const c = controls.current;
      if (!c || value.source === sync.id || value.key === last.current) return;
      suppress.current = true;
      last.current = value.key;
      // Clear any local damping delta before applying the peer's exact pose.
      const damping = c.enableDamping;
      c.enableDamping = false;
      c.update();
      camera.position.fromArray(value.position);
      if (
        camera instanceof THREE.OrthographicCamera &&
        value.zoom &&
        Number.isFinite(value.zoom)
      ) {
        camera.zoom = value.zoom;
        camera.updateProjectionMatrix();
      }
      c.target.fromArray(value.target);
      c.update();
      c.enableDamping = damping;
      suppress.current = false;
      interaction.move();
      invalidate();
    });
  }, [sync?.channel, sync?.id, camera, interaction, invalidate]);
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const min = new THREE.Vector3(...(bounds[0] as [number, number, number])),
      max = new THREE.Vector3(...(bounds[1] as [number, number, number]));
    const center = min.clone().add(max).multiplyScalar(0.5);
    const extent =
      Math.max(max.x - min.x, max.y - min.y, max.z - min.z, 0.8) *
      (hero ? Math.max(1, 1.5 / (size.width / size.height)) : 1);
    camera.up.set(0, 0, 1);
    const offsets = {
      reset: [1.1, -1.7, 1.1],
      front: [0, -2.25, 0.16],
      side: [2.25, 0, 0.16],
      top: [0.001, -0.001, 2.3],
    };
    const d = offsets[view];
    const damping = c.enableDamping;
    c.enableDamping = false;
    c.update();
    camera.position
      .copy(center)
      .add(new THREE.Vector3(d[0] * extent, d[1] * extent, d[2] * extent));
    camera.lookAt(center);
    c.target.copy(center);
    if (camera instanceof THREE.OrthographicCamera) {
      // Fit the projected bounds, rather than a sphere that makes side views tiny.
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(
        camera.quaternion,
      );
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      let left = Infinity,
        rightmost = -Infinity,
        bottom = Infinity,
        top = -Infinity;
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z]) {
            const corner = new THREE.Vector3(x, y, z).sub(center);
            const horizontal = corner.dot(right),
              vertical = corner.dot(up);
            left = Math.min(left, horizontal);
            rightmost = Math.max(rightmost, horizontal);
            bottom = Math.min(bottom, vertical);
            top = Math.max(top, vertical);
          }
      camera.zoom = Math.min(
        size.width / (Math.max(rightmost - left, 0.2) * 1.3),
        size.height / (Math.max(top - bottom, 0.2) * 1.3),
      );
      camera.updateProjectionMatrix();
    }
    c.update();
    c.enableDamping = damping;
    invalidate();
  }, [
    camera,
    bounds,
    view,
    trigger,
    hero,
    size.width,
    size.height,
    invalidate,
  ]);
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) ||
        document.activeElement !== el
      )
        return;
      e.preventDefault();
      const c = controls.current;
      if (!c) return;
      const distance = camera.position.distanceTo(c.target),
        step = distance * (e.shiftKey ? 0.055 : 0.022);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(
          camera.quaternion,
        ),
        up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      const delta =
        e.key === "ArrowRight"
          ? right.multiplyScalar(step)
          : e.key === "ArrowLeft"
            ? right.multiplyScalar(-step)
            : e.key === "ArrowUp"
              ? up.multiplyScalar(step)
              : up.multiplyScalar(-step);
      interaction.move();
      camera.position.add(delta);
      c.target.add(delta);
      c.update();
      invalidate();
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [camera, container, interaction, invalidate]);
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.2}
      minDistance={0.2}
      maxDistance={100}
      maxPolarAngle={Math.PI * 0.96}
      onStart={() => interaction.start()}
      onEnd={() => interaction.end()}
      onChange={() => {
        interaction.move();
        if (!sync || suppress.current || !controls.current) return;
        const position = camera.position.toArray(),
          target = controls.current.target.toArray();
        const zoom =
          camera instanceof THREE.OrthographicCamera ? camera.zoom : 1;
        const key = [...position, ...target, zoom]
          .map((n) => n.toFixed(5))
          .join(",");
        if (key !== last.current) {
          last.current = key;
          sync.channel.publish({
            position,
            target,
            zoom,
            source: sync.id,
            key,
          });
        }
      }}
    />
  );
}
function SceneGuides({
  bounds,
  showAxes,
  showBounds,
  background,
}: {
  bounds: Bounds;
  showAxes: boolean;
  showBounds: boolean;
  background: "light" | "dark";
}) {
  const extent = Math.max(...bounds[1].map((v, i) => v - bounds[0][i]), 0.5);
  const center = bounds[0].map((v, i) => (v + bounds[1][i]) / 2) as [
    number,
    number,
    number,
  ];
  const edges = useMemo(() => {
    const box = new THREE.BoxGeometry(
      ...(bounds[1].map((v, i) => Math.max(v - bounds[0][i], 0.001)) as [
        number,
        number,
        number,
      ]),
    );
    const geometry = new THREE.EdgesGeometry(box);
    box.dispose();
    return geometry;
  }, [bounds]);
  useEffect(() => () => edges.dispose(), [edges]);
  return (
    <>
      {showAxes && (
        <axesHelper
          args={[extent * 0.22]}
          position={bounds[0] as [number, number, number]}
        />
      )}
      {showBounds && (
        <lineSegments geometry={edges} position={center}>
          <lineBasicMaterial
            color={background === "dark" ? "#8ebeff" : "#6882a4"}
            transparent
            opacity={0.65}
          />
        </lineSegments>
      )}
    </>
  );
}

function RendererTools({
  background,
  snapshotRef,
}: {
  background: "light" | "dark";
  snapshotRef: React.RefObject<
    ((options?: { transparent?: boolean }) => void) | null
  >;
}) {
  const { gl, scene, camera, invalidate } = useThree();
  useEffect(() => {
    gl.setClearColor(background === "dark" ? "#171b22" : "#f5f5f7", 1);
    invalidate();
  }, [background, gl, invalidate]);
  useEffect(() => {
    const snapshot = (options?: { transparent?: boolean }) => {
      // Capture the current camera at its existing point budget. No persistent
      // drawing buffer or extra render loop is needed for a one-shot export.
      const background = gl.getClearColor(new THREE.Color()),
        alpha = gl.getClearAlpha();
      if (options?.transparent) gl.setClearColor(background, 0);
      gl.render(scene, camera);
      gl.domElement.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `Goat3D-view-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, "image/png");
      if (options?.transparent) {
        gl.setClearColor(background, alpha);
        invalidate();
      }
    };
    snapshotRef.current = snapshot;
    return () => {
      if (snapshotRef.current === snapshot) snapshotRef.current = null;
    };
  }, [gl, scene, camera, snapshotRef]);
  return null;
}

export function PointViewer({
  cloud,
  language,
  pointSize = 0.015,
  hero = false,
  bounds: givenBounds,
  fitKey,
  colourMode = "source",
  hiddenPoints,
  onPointPick,
  loading = false,
  sync,
  maxPoints = 40000,
  interactionPoints = 12000,
  showGrid = true,
  showAxes = false,
  showBounds = false,
  background = "light",
  projection = "perspective",
  controllerRef,
}: PointViewerProps) {
  const t = copy[language];
  const interaction = useMemo(createInteractionChannel, []);
  const budget = Math.max(
    1,
    Math.floor(hero ? Math.min(maxPoints, 24000) : maxPoints),
  );
  useEffect(() => () => interaction.dispose(), [interaction]);
  const container = useRef<HTMLDivElement>(null);
  const snapshotRef = useRef<
    ((options?: { transparent?: boolean }) => void) | null
  >(null);
  const [view, setView] = useState<View>("reset"),
    [trigger, setTrigger] = useState(0),
    [failed, setFailed] = useState(false);
  const bounds = useMemo<Bounds>(() => {
    if (givenBounds) return givenBounds;
    if (!cloud?.positions.length)
      return [
        [-2, -2, 0],
        [2, 2, 1.4],
      ];
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    cloud.positions.forEach((p) =>
      p.forEach((v, i) => {
        lo[i] = Math.min(lo[i], v);
        hi[i] = Math.max(hi[i], v);
      }),
    );
    if (hero) {
      /* Display framing only: retain every floor point in the geometry. */ const threshold =
          lo[2] + (hi[2] - lo[2]) * 0.08,
        body = cloud.positions.filter((p) => p[2] > threshold);
      if (body.length > 100) {
        const lower = [Infinity, Infinity, Infinity],
          upper = [-Infinity, -Infinity, -Infinity];
        body.forEach((p) =>
          p.forEach((v, i) => {
            lower[i] = Math.min(lower[i], v);
            upper[i] = Math.max(upper[i], v);
          }),
        );
        const centre = lower.map((v, i) => (v + upper[i]) / 2);
        return [
          lower.map((v, i) => centre[i] + (v - centre[i]) * 0.78),
          upper.map((v, i) => centre[i] + (v - centre[i]) * 0.78),
        ];
      }
    }
    return [lo, hi];
  }, [givenBounds, cloud, fitKey, hero]);
  const choose = (v: View) => {
    setView(v);
    setTrigger((s) => s + 1);
  };
  useEffect(() => {
    if (!controllerRef) return;
    const controller: ViewerController = {
      snapshot: (options) => snapshotRef.current?.(options),
      fit: () => choose("reset"),
      setView: choose,
    };
    controllerRef.current = controller;
    return () => {
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, [controllerRef]);
  return (
    <div
      data-testid="viewport"
      data-projection={projection}
      data-background={background}
      data-grid={String(showGrid)}
      data-axes={String(showAxes)}
      data-bounds={String(showBounds)}
      data-point-budget={budget}
      data-rendered-points="0"
      data-interacting="false"
      className={`point-viewer ${hero ? "hero-viewer" : ""} ${background === "dark" ? "dark-viewer" : ""}`}
      ref={container}
      tabIndex={0}
      role="region"
      aria-label={language === "zh" ? "三维点云视窗" : "3D point cloud viewer"}
      onPointerDown={() => container.current?.focus({ preventScroll: true })}
    >
      {!failed ? (
        <Canvas
          camera={{
            position: [3, -5, 3],
            fov: 36,
            up: [0, 0, 1],
            near: 0.01,
            far: 200,
          }}
          frameloop="demand"
          dpr={1}
          gl={{
            antialias: false,
            alpha: true,
            powerPreference: "high-performance",
          }}
          onCreated={({ gl }) => {
            gl.setClearColor("#F5F5F7", 1);
            gl.domElement.addEventListener("webglcontextlost", () =>
              setFailed(true),
            );
          }}
          fallback={<div className="viewer-fallback">WebGL unavailable</div>}
        >
          <Suspense fallback={null}>
            {projection === "orthographic" ? (
              <OrthographicCamera
                makeDefault
                position={[3, -5, 3]}
                up={[0, 0, 1]}
                near={0.01}
                far={200}
              />
            ) : (
              <PerspectiveCamera
                makeDefault
                position={[3, -5, 3]}
                up={[0, 0, 1]}
                fov={36}
                near={0.01}
                far={200}
              />
            )}
            <RendererTools background={background} snapshotRef={snapshotRef} />
            {showGrid && (
              <gridHelper
                args={[
                  20,
                  40,
                  background === "dark" ? "#343e4d" : "#e0e0e5",
                  background === "dark" ? "#27313e" : "#ebebef",
                ]}
                rotation={[Math.PI / 2, 0, 0]}
                position={[0, 0, -0.006]}
              />
            )}
            <SceneGuides
              bounds={bounds}
              showAxes={showAxes}
              showBounds={showBounds}
              background={background}
            />
            {cloud && (
              <PointObject
                cloud={cloud}
                size={pointSize}
                mode={colourMode}
                hidden={hiddenPoints}
                onPointPick={onPointPick}
                budget={budget}
                interactionBudget={Math.min(budget, interactionPoints)}
                interaction={interaction}
                container={container}
                background={background}
              />
            )}
            <Rig
              bounds={bounds}
              view={view}
              trigger={trigger}
              container={container}
              sync={sync}
              hero={hero}
              interaction={interaction}
            />
          </Suspense>
        </Canvas>
      ) : (
        <div className="viewer-fallback">
          {language === "zh"
            ? "三维渲染上下文已重置，请刷新页面。"
            : "3D context reset. Refresh to reconnect."}
        </div>
      )}
      <div className="view-label">
        {hero ? t.interactive : language === "zh" ? "三维视窗" : "3D view"}
        <span className="view-label-separator" />
        {cloud ? t.metric : "—"}
      </div>
      {!hero && (
        <div className="view-tools" aria-label={t.viewMode}>
          <button title={t.reset} onClick={() => choose("reset")}>
            <RotateCcw size={15} />
          </button>
          <button onClick={() => choose("front")}>{t.front}</button>
          <button onClick={() => choose("side")}>{t.side}</button>
          <button onClick={() => choose("top")}>{t.top}</button>
          <button title={t.fit} onClick={() => choose("reset")}>
            <Focus size={15} />
          </button>
        </div>
      )}

      <div className="viewer-bottom">
        <span>
          <Move size={12} />
          {hero ? t.drag : t.shortcut}
        </span>
        {hero && (
          <button onClick={() => choose("reset")} aria-label={t.reset}>
            <RotateCcw size={13} />
          </button>
        )}
      </div>
      {loading && (
        <div className="cloud-loading">
          <span className="spinner" />
          {t.loading}
        </div>
      )}
      {!cloud && !loading && (
        <div className="viewer-empty">
          <ChevronUp size={28} />
          <p>{t.empty}</p>
          <ArrowUpRight size={18} />
        </div>
      )}
    </div>
  );
}
