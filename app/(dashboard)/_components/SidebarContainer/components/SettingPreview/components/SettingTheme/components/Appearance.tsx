import Image from "next/image";
import dark from "../../../../../../../../img/dark.png";
import light from "../../../../../../../../img/light.png";

interface AppearanceProps {
  selectedMode: string;
  setSelectedMode: (mode: string) => void;
}

const Appearance: React.FC<AppearanceProps> = ({
  selectedMode,
  setSelectedMode,
}) => (
  <div className="grid gap-x-9 gap-y-6 grid-cols-1 md:grid-cols-custom-grid pb-6">
    <div className="flex flex-col gap-y-1">
      <h2 className="font-sans text-sm/snug font-medium text-cu-text">
        Appearance
      </h2>
      <p className="font-sans text-xs/6 text-cu-text-secondary">
        Choose light or dark mode.
      </p>
    </div>
    <div className="block">
      <div className="flex flex-wrap gap-4 justify-start">
        <button
          type="button"
          onClick={() => setSelectedMode("light")}
          className="cursor-pointer text-left"
        >
          <Image
            src={light}
            alt="Light Mode"
            height={60}
            className={`w-auto h-auto cursor-pointer border rounded-xl p-2 ${
              selectedMode === "light"
                ? "border-cu-accent ring-2 ring-cu-accent"
                : "border-cu-border"
            }`}
          />
          <p
            className={`font-sans text-sm/5 px-3 py-2 mt-2 ${
              selectedMode === "light"
                ? "text-cu-text font-medium"
                : "text-cu-text-secondary"
            }`}
          >
            Light
          </p>
        </button>

        <button
          type="button"
          onClick={() => setSelectedMode("dark")}
          className="cursor-pointer text-left"
        >
          <Image
            src={dark}
            alt="Dark Mode"
            height={60}
            className={`w-auto h-auto cursor-pointer border rounded-xl p-2 ${
              selectedMode === "dark"
                ? "border-cu-accent ring-2 ring-cu-accent"
                : "border-cu-border"
            }`}
          />
          <p
            className={`font-sans text-sm/5 px-3 py-2 mt-2 ${
              selectedMode === "dark"
                ? "text-cu-text font-medium"
                : "text-cu-text-secondary"
            }`}
          >
            Dark
          </p>
        </button>
      </div>
    </div>
  </div>
);

export default Appearance;
