export type Language = "zh" | "en";
export type Stage = "observed" | "completed" | "parts";
export type Bounds = [number[], number[]];
export interface Instance {
  id: number;
  point_count: number;
  bounds: Bounds;
  color: number[] | string;
  quality_flags: string[];
  stages: { observed: boolean; completed: boolean; parts: boolean };
}
export interface Scene {
  id: string;
  name: string;
  point_count: number;
  bounds: Bounds;
  instances: Instance[];
  unit: string;
  up_axis: string;
  quality_flags: string[];
  kind: string;
}
export interface Cloud {
  positions: number[][];
  colors: number[][] | null;
  point_ids: number[];
  part_ids?: number[];
  instance_ids?: number[];
  total: number;
  source: string;
  sampled: boolean;
}
export interface Example {
  id: string;
  name_zh: string;
  name_en: string;
  count: number | null;
  kind: string;
}
export interface Model {
  id: string;
  status: string;
  provider: string;
  description: string;
}
export interface Job {
  id: string;
  kind?: string;
  instance_id?: number;
  scene_id?: string;
  status: string;
  progress: number;
  stage: string;
  result_scene_id?: string;
  error?: { code: string; message: string };
}
