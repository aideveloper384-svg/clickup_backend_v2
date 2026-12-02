"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "light" | "dark";
export type AccentName =
  | "indigo"
  | "purple"
  | "blue"
  | "pink"
  | "violet"
  | "orange"
  | "teal"
  | "mint";

export const ACCENT_OPTIONS: Array<{
  id: AccentName;
  label: string;
  swatch: string;
  legacyColor: string;
}> = [
  { id: "indigo", label: "Indigo", swatch: "#5f55ee", legacyColor: "indigo-500" },
  { id: "purple", label: "Purple", swatch: "#7b68ee", legacyColor: "purple-500" },
  { id: "blue", label: "Blue", swatch: "#1090e0", legacyColor: "blue-500" },
  { id: "teal", label: "Teal", swatch: "#0d9488", legacyColor: "teal-500" },
  { id: "mint", label: "Mint", swatch: "#10b981", legacyColor: "emerald-600" },
  { id: "orange", label: "Orange", swatch: "#e8741a", legacyColor: "orange-500" },
  { id: "pink", label: "Pink", swatch: "#e93d82", legacyColor: "pink-500" },
  { id: "violet", label: "Violet", swatch: "#9b51e0", legacyColor: "sky-500" },
];

type ThemeContextValue = {
  mode: ThemeMode;
  accent: AccentName;
  highContrast: boolean;
  setMode: (mode: ThemeMode) => void;
  setAccent: (accent: AccentName) => void;
  setHighContrast: (highContrast: boolean) => void;
  toggleMode: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_MODE = "cu_theme_mode";
const STORAGE_ACCENT = "cu_theme_accent";
const STORAGE_CONTRAST = "cu_theme_contrast";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>("light");
  const [accent, setAccentState] = useState<AccentName>("indigo");
  const [highContrast, setHighContrastState] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const savedMode = localStorage.getItem(STORAGE_MODE);
    const savedAccent = localStorage.getItem(STORAGE_ACCENT);
    const savedContrast = localStorage.getItem(STORAGE_CONTRAST);

    if (savedMode === "dark" || savedMode === "light") {
      setModeState(savedMode);
    }
    if (
      savedAccent &&
      ACCENT_OPTIONS.some((option) => option.id === savedAccent)
    ) {
      setAccentState(savedAccent as AccentName);
    }
    if (savedContrast === "high") {
      setHighContrastState(true);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const root = document.documentElement;
    if (mode === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    root.setAttribute("data-accent", accent);
    if (highContrast) {
      root.setAttribute("data-contrast", "high");
    } else {
      root.removeAttribute("data-contrast");
    }
    localStorage.setItem(STORAGE_MODE, mode);
    localStorage.setItem(STORAGE_ACCENT, accent);
    localStorage.setItem(STORAGE_CONTRAST, highContrast ? "high" : "normal");
  }, [mode, accent, highContrast, hydrated]);

  const setMode = (next: ThemeMode) => setModeState(next);
  const setAccent = (next: AccentName) => setAccentState(next);
  const setHighContrast = (next: boolean) => setHighContrastState(next);
  const toggleMode = () =>
    setModeState((current) => (current === "dark" ? "light" : "dark"));

  return (
    <ThemeContext.Provider
      value={{
        mode,
        accent,
        highContrast,
        setMode,
        setAccent,
        setHighContrast,
        toggleMode,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    return {
      mode: "light" as ThemeMode,
      accent: "indigo" as AccentName,
      highContrast: false,
      setMode: () => {},
      setAccent: () => {},
      setHighContrast: () => {},
      toggleMode: () => {},
    };
  }
  return context;
}
