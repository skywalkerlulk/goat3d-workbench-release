export type CameraState = {
  position: number[];
  target: number[];
  zoom?: number;
  source: string;
  key: string;
};
export type CameraSyncChannel = ReturnType<typeof createCameraSyncChannel>;
export type CameraSync = { id: string; channel: CameraSyncChannel };
export function createCameraSyncChannel() {
  let current: CameraState | null = null;
  const listeners = new Set<(value: CameraState) => void>();
  return {
    publish(value: CameraState) {
      if (current?.key === value.key) return;
      current = value;
      listeners.forEach((listener) => listener(value));
    },
    subscribe(listener: (value: CameraState) => void) {
      listeners.add(listener);
      if (current) listener(current);
      return () => {
        listeners.delete(listener);
      };
    },
    reset() {
      current = null;
    },
  };
}
