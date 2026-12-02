import { Icons } from "@/icons/icons";
import { ACCENT_OPTIONS } from "@/context/ThemeProvider/ThemeProvider";

interface ThemeColorProps {
  activeColor: string;
  handleColorChange: (color: string) => void;
}

const ThemeColor: React.FC<ThemeColorProps> = ({
  activeColor,
  handleColorChange,
}) => (
  <div className="grid gap-x-9 gap-y-6 grid-cols-1 md:grid-cols-custom-grid pb-6">
    <div className="flex flex-col gap-y-1">
      <h2 className="font-sans text-sm/snug font-medium text-cu-text">
        Theme color
      </h2>
      <p className="font-sans text-xs/6 text-cu-text-secondary">
        Choose a preferred accent color for the app.
      </p>
    </div>
    <div className="block">
      <ul className="relative gap-[14px] flex flex-wrap -m-1">
        {ACCENT_OPTIONS.map((option) => {
          const isSelected =
            activeColor === option.id || activeColor === option.legacyColor;
          return (
            <li key={option.id}>
              <button
                type="button"
                aria-label={`Accent ${option.label}`}
                onClick={() => handleColorChange(option.id)}
                className={`flex items-center justify-center rounded-[14px] w-11 h-11 bg-cu-elevated border-2 transition ${
                  isSelected
                    ? "border-cu-accent cursor-default"
                    : "border-transparent hover:border-cu-border-strong cursor-pointer"
                }`}
              >
                <span
                  className="flex justify-center items-center w-8 h-8 rounded-lg"
                  style={{ backgroundColor: option.swatch }}
                >
                  {isSelected && (
                    <Icons.Check className="text-[12px] text-white" />
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  </div>
);

export default ThemeColor;
