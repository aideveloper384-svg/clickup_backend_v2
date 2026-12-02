import { AddIcons } from "../../../../../AddIcons";

interface IconAndColorPickerProps {
  onColorChange?: (color: string) => void;
  onIconSelect?: (icon: keyof typeof AddIcons) => void;
}

const COLORS = [
  "indigo-500",
  "blue-500",
  "green-500",
  "yellow-500",
  "orange-500",
  "red-500",
  "purple-500",
  "pink-500",
];

const ICONS: (keyof typeof AddIcons)[] = [
  "Bug",
  "Desktop",
  "Globe",
  "Home",
  "Rocket",
  "Star",
  "Users",
  "Wallet",
];

export default function IconAndColorPicker({
  onColorChange,
  onIconSelect,
}: IconAndColorPickerProps) {
  return (
    <div className="flex flex-col gap-3 px-4">
      <div className="flex flex-wrap gap-2">
        {COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={`Use ${color}`}
            onClick={() => onColorChange?.(color)}
            className={`h-6 w-6 rounded-full border border-gray-200 bg-${color}`}
          />
        ))}
      </div>
      <div className="grid grid-cols-8 gap-1">
        {ICONS.map((icon) => {
          const IconComponent = AddIcons[icon];
          if (!IconComponent) return null;
          return (
            <button
              key={icon}
              type="button"
              aria-label={`Use ${icon} icon`}
              onClick={() => onIconSelect?.(icon)}
              className="flex h-7 w-7 items-center justify-center rounded border border-transparent text-gray-600 hover:border-gray-200 hover:bg-gray-50"
            >
              <IconComponent className="text-[14px]" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
