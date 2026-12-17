import type { Language } from "./types";

export function readLanguagePreference(storage: Storage): Language {
  const current = storage.getItem("goat3d.language");
  if (current === "en" || current === "zh") return current;
  const language = storage.getItem("sheep3d.language") === "en" ? "en" : "zh";
  storage.setItem("goat3d.language", language);
  return language;
}
