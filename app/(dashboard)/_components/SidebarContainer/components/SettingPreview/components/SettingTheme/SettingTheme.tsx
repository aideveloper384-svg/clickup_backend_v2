"use client";

import ThemeColor from "./components/ThemeColor";
import Appearance from "./components/Appearance";
import Contrast from "./components/Contrast";
import { AccentName, useTheme } from "@/context/ThemeProvider/ThemeProvider";

export default function SettingTheme() {
  const { mode, setMode, accent, setAccent, highContrast, setHighContrast } =
    useTheme();

  return (
    <>
      <ThemeColor
        activeColor={accent}
        handleColorChange={(color) => setAccent(color as AccentName)}
      />
      <Appearance
        selectedMode={mode}
        setSelectedMode={(next) => setMode(next as "light" | "dark")}
      />
      <Contrast
        highContrast={highContrast}
        setHighContrast={setHighContrast}
      />
    </>
  );
}
