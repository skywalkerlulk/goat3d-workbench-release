import { useEffect } from "react";
import {
  ArrowUpRight,
  Cable,
  Expand,
  Layers2,
  LockKeyhole,
  Ruler,
  Weight,
  X,
} from "lucide-react";
import type { Language } from "./types";
export type SectionKind = "cg" | "ag";
const girthOverview = "/reference/girth/girth-overview.png";
const measurements = [
  { code: "BH", zh: "体高", en: "Body height" },
  { code: "BL", zh: "体长", en: "Body length" },
  { code: "CG", zh: "胸围", en: "Chest girth" },
  { code: "AG", zh: "腹围", en: "Abdomen girth" },
  { code: "CW", zh: "胸宽", en: "Chest width" },
  { code: "RW", zh: "臀宽", en: "Rump width" },
] as const;
const text = (language: Language, zh: string, en: string) =>
  language === "zh" ? zh : en;
export function MeasurementPanel({
  language,
  onSections,
  onPrediction,
}: {
  language: Language;
  onSections: () => void;
  onPrediction: () => void;
}) {
  return (
    <>
      <h2>{text(language, "个体体尺", "Body measurements")}</h2>
      <p className="panel-desc">
        {text(
          language,
          "六项体尺界面已预留，测量流程待接入。",
          "Six measurement fields are reserved. The measurement workflow awaits integration.",
        )}
      </p>
      <span className="status-tag">
        <LockKeyhole size={12} />
        {text(language, "待接入", "Reserved")}
      </span>
      <div
        className="measurement-grid measurement-empty-grid"
        data-testid="measurement-values"
      >
        {measurements.map((item) => (
          <div key={item.code} data-measurement={item.code}>
            <span>
              {language === "zh" ? item.zh : item.en}
              <small> {item.code}</small>
            </span>
            <strong>
              —<small>cm</small>
            </strong>
          </div>
        ))}
      </div>
      <button className="button primary full reserved-action" disabled>
        {text(language, "计算体尺 · 待接入", "Measure · reserved")}
      </button>
      <button
        className="button subtle full"
        data-testid="open-sections"
        onClick={onSections}
      >
        <Layers2 size={15} />
        {text(language, "截面分析", "Cross-sections")}
      </button>
      <button className="button subtle full" onClick={onPrediction}>
        <Weight size={15} />
        {text(language, "体重预测", "Weight prediction")}
      </button>
      <p className="small-note">
        {text(
          language,
          "可先查看胸围与腹围截面轮廓，测量功能待接入。",
          "Explore reference chest and abdomen contours. Measurement integration is pending.",
        )}
      </p>
    </>
  );
}
export function PredictionPanel({
  language,
  selected,
  onMeasurements,
}: {
  language: Language;
  selected: number | null;
  onMeasurements: () => void;
}) {
  return (
    <div data-testid="prediction-panel">
      <h2>{text(language, "体重预测", "Weight prediction")}</h2>
      <p className="panel-desc">
        {text(
          language,
          "根据个体体尺与三维形状进行体重估计，预测流程预留。",
          "A reserved workflow for estimating weight from individual measurements and 3D shape.",
        )}
      </p>
      <div className="prediction-result-card">
        <span>{text(language, "预测体重", "Predicted weight")}</span>
        <div className="prediction-readout">
          <strong className="prediction-value" data-testid="prediction-value">
            —
          </strong>
          <small>kg</small>
        </div>
        <p>{text(language, "尚未执行预测", "No prediction performed")}</p>
      </div>
      <div className="checkpoint-empty">
        <Cable size={18} />
        <div>
          <strong>
            {text(language, "Checkpoint 未配置", "Checkpoint not configured")}
          </strong>
          <p>
            {text(
              language,
              "体重模型接口待接入。配置并验证模型后开放预测。",
              "The weight provider is reserved. Prediction will be available after model integration and validation.",
            )}
          </p>
        </div>
      </div>
      <div className="prediction-input-list">
        <div>
          <span>{text(language, "当前个体", "Animal")}</span>
          <strong>
            {selected
              ? `${text(language, "羊只", "Goat")} ${String(selected).padStart(2, "0")}`
              : text(language, "待选择", "Select an animal")}
          </strong>
        </div>
        <div>
          <span>{text(language, "六项体尺", "Six measurements")}</span>
          <strong>{text(language, "待测量", "Pending")}</strong>
        </div>
        <div>
          <span>{text(language, "三维形状特征", "3D shape features")}</span>
          <strong>{text(language, "待提取", "Pending")}</strong>
        </div>
        <div>
          <span>{text(language, "预测置信度", "Confidence")}</span>
          <strong>—</strong>
        </div>
      </div>
      <button
        className="button primary full reserved-action"
        data-testid="predict-weight"
        disabled
      >
        <Weight size={15} />
        {text(language, "开始预测 · 待配置", "Predict · not configured")}
      </button>
      <button className="button subtle full" onClick={onMeasurements}>
        <Ruler size={15} />
        {text(language, "查看体尺界面", "View measurements")}
      </button>
    </div>
  );
}
export function SectionPanel({
  language,
  kind,
  setKind,
  position,
  setPosition,
  thickness,
  setThickness,
  showReference,
  toggleReference,
  openGallery,
}: {
  language: Language;
  kind: SectionKind;
  setKind: (kind: SectionKind) => void;
  position: number;
  setPosition: (value: number) => void;
  thickness: number;
  setThickness: (value: number) => void;
  showReference: boolean;
  toggleReference: () => void;
  openGallery: () => void;
}) {
  return (
    <div className="section-controls" data-testid="section-panel">
      <h2>{text(language, "胸腹围切片", "Girth cross-sections")}</h2>
      <p className="panel-desc">
        {text(
          language,
          "查看胸围与腹围截面轮廓，当前羊只的切片流程待接入。",
          "Explore reference chest and abdomen contours. Current-animal slicing is reserved.",
        )}
      </p>
      <div className="segmented-control">
        {(["cg", "ag"] as const).map((value) => (
          <button
            key={value}
            data-testid={`section-kind-${value}`}
            aria-pressed={kind === value}
            className={kind === value ? "active" : ""}
            onClick={() => setKind(value)}
          >
            {value === "cg"
              ? text(language, "胸围 CG", "Chest CG")
              : text(language, "腹围 AG", "Abdomen AG")}
          </button>
        ))}
      </div>
      <div className="placeholder-banner">
        <LockKeyhole size={14} />
        <span>
          {text(
            language,
            "界面预留 · 不执行当前羊切片",
            "Interface preview · no live slicing",
          )}
        </span>
      </div>
      <div className="control-section">
        <div className="section-label">
          {text(language, "未来切片参数", "Future slice parameters")}
        </div>
        <label className="setting-row" htmlFor="section-offset">
          <span>{text(language, "切面偏移", "Plane offset")}</span>
          <output>
            {position > 0 ? "+" : ""}
            {position} mm
          </output>
        </label>
        <input
          id="section-offset"
          data-testid="section-position"
          aria-label={text(language, "预留切面偏移", "Reserved plane offset")}
          type="range"
          min="-20"
          max="20"
          step="1"
          value={position}
          onChange={(event) => setPosition(Number(event.target.value))}
        />
        <label className="setting-row" htmlFor="section-thickness">
          <span>{text(language, "薄片厚度", "Slice thickness")}</span>
          <div>
            <input
              id="section-thickness"
              type="number"
              min="1"
              max="50"
              value={thickness}
              onChange={(event) =>
                setThickness(
                  Math.max(1, Math.min(50, Number(event.target.value) || 1)),
                )
              }
            />{" "}
            mm
          </div>
        </label>
        <p className="setting-hint">
          {text(
            language,
            "仅保存界面参数，参考图不会随参数重算。",
            "These are interface values only; reference images are not recomputed.",
          )}
        </p>
      </div>
      <div className="info-pair">
        <span>
          {kind === "cg"
            ? text(language, "当前胸围", "Current chest girth")
            : text(language, "当前腹围", "Current abdomen girth")}
        </span>
        <strong>
          — <small>cm</small>
        </strong>
      </div>
      <button
        className="button primary full reserved-action"
        data-testid="run-section"
        disabled
      >
        {text(
          language,
          "提取当前羊截面 · 待接入",
          "Extract current section · reserved",
        )}
      </button>
      <button
        className="button subtle full"
        data-testid="show-section-reference"
        aria-pressed={showReference}
        onClick={toggleReference}
      >
        <Layers2 size={15} />
        {showReference
          ? text(language, "隐藏参考预览", "Hide reference")
          : text(language, "显示参考预览", "Show reference")}
      </button>
      <button
        className="button subtle full"
        data-testid="open-reference-gallery"
        onClick={openGallery}
      >
        <Expand size={15} />
        {text(language, "查看胸围／腹围图库", "Open CG / AG gallery")}
      </button>
    </div>
  );
}
export function SectionReferenceCard({
  language,
  onClose,
  openGallery,
}: {
  language: Language;
  onClose: () => void;
  openGallery: () => void;
}) {
  return (
    <div className="measurement-preview-workspace">
      <section
        className="section-reference-card"
        data-testid="section-reference-card"
      >
        <header>
          <strong>
            {text(
              language,
              "胸围与腹围截面轮廓",
              "Chest and abdomen cross-sectional contours",
            )}
          </strong>
          <div>
            <button
              aria-label={text(
                language,
                "放大参考图库",
                "Expand reference gallery",
              )}
              onClick={openGallery}
            >
              <Expand size={13} />
            </button>
            <button
              aria-label={text(
                language,
                "关闭参考预览",
                "Close reference preview",
              )}
              onClick={onClose}
            >
              <X size={13} />
            </button>
          </div>
        </header>
        <figure>
          <a
            href={girthOverview}
            target="_blank"
            rel="noreferrer"
            title={text(language, "查看原图", "Open original image")}
          >
            <img
              data-testid="section-reference-image"
              src={girthOverview}
              alt={text(
                language,
                "胸围与腹围截面轮廓组合图",
                "Combined chest and abdomen cross-sectional contour reference",
              )}
              loading="lazy"
            />
          </a>
          <figcaption>
            {text(
              language,
              "胸围与腹围观测点及拟合轮廓",
              "Chest and abdomen section points and fitted contours",
            )}
          </figcaption>
        </figure>
      </section>
    </div>
  );
}
export function GirthGallery({
  language,
  onClose,
}: {
  language: Language;
  onClose: () => void;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="reference-gallery"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reference-gallery-title"
      >
        <header>
          <div>
            <h2 id="reference-gallery-title">
              {text(
                language,
                "胸围与腹围截面轮廓",
                "Chest and abdomen cross-sectional contours",
              )}
            </h2>
            <p>
              {text(
                language,
                "CG／AG观测点与拟合轮廓",
                "CG / AG section points and fitted contours",
              )}
            </p>
          </div>
          <button
            aria-label={text(
              language,
              "关闭参考图库",
              "Close reference gallery",
            )}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <figure className="reference-gallery-overview">
          <a href={girthOverview} target="_blank" rel="noreferrer">
            <img
              data-testid="girth-overview-image"
              src={girthOverview}
              alt={text(
                language,
                "胸围与腹围截面轮廓组合图",
                "Combined chest and abdomen cross-sectional contour reference",
              )}
            />
          </a>
          <figcaption>
            <span>
              {text(
                language,
                "胸围与腹围观测点及拟合轮廓",
                "Chest and abdomen section points and fitted contours",
              )}
            </span>
            <a href={girthOverview} target="_blank" rel="noreferrer">
              {text(language, "查看原图", "Open original image")}{" "}
              <ArrowUpRight size={12} />
            </a>
          </figcaption>
        </figure>
      </section>
    </div>
  );
}
