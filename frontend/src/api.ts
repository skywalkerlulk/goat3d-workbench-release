import type { Cloud, Example, Job, Model, Scene, Stage } from "./types";
export const API = (import.meta.env.VITE_API_BASE as string | undefined) || "";
export class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API}/api${path}`, init);
  } catch {
    throw new ApiError("offline", "The local analysis service is unavailable.");
  }
  if (!response.ok) {
    let body: any;
    try {
      body = await response.json();
    } catch {}
    const d = body?.detail;
    throw new ApiError(
      typeof d === "object" ? d?.code || "request_failed" : "request_failed",
      typeof d === "string"
        ? d
        : d?.message || `Request failed (${response.status})`,
    );
  }
  return response.json();
}
const json = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
export const api = {
  health: () => request<unknown>("/health"),
  models: () => request<{ models: Model[] }>("/models"),
  examples: () => request<{ examples: Example[] }>("/examples"),
  loadExample: (id: string) =>
    request<Scene>(`/examples/${encodeURIComponent(id)}/load`, {
      method: "POST",
    }),
  upload: (file: File, unit: string, up: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("unit", unit);
    form.append("up_axis", up);
    return request<Scene>("/scenes", { method: "POST", body: form });
  },
  scene: (id: string) => request<Scene>(`/scenes/${id}`),
  points: (
    id: string,
    instance: number | null = null,
    stage: Stage = "observed",
    limit = 40000,
  ) =>
    request<Cloud>(
      `/scenes/${id}/points?stage=${stage}&color_mode=source&limit=${limit}${instance ? `&instance_id=${instance}` : ""}`,
    ),
  segment: (id: string, options: unknown) =>
    request<Job>(`/scenes/${id}/segment`, json(options)),
  process: (
    scene: string,
    instance: number,
    kind: "complete" | "parts",
    source_stage = "observed",
  ) =>
    request<Job>(
      `/scenes/${scene}/instances/${instance}/${kind}`,
      json({ source_stage }),
    ),
  job: (id: string) => request<Job>(`/jobs/${id}`),
  cancel: (id: string) =>
    request<Job>(`/jobs/${id}/cancel`, { method: "POST" }),
  importResult: (
    scene: string,
    instance: number,
    file: File,
    stage: string,
    source_stage: string,
  ) => {
    const form = new FormData();
    form.append("file", file);
    form.append("stage", stage);
    form.append("source_stage", source_stage);
    return request<Scene>(`/scenes/${scene}/instances/${instance}/results`, {
      method: "POST",
      body: form,
    });
  },
  exportURL: (id: string, instance: number | null) =>
    `${API}/api/scenes/${id}/export${instance ? `?instance_id=${instance}` : ""}`,
};
