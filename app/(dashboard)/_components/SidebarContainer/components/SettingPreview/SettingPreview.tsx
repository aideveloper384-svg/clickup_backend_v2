import SettingProfile from "./components/SettingProfile";
import SettingAuth from "./components/SettingAuth";
import SettingLanguage from "./components/SettingLanguage";
import SettingDangerZone from "./components/SettingDangerZone";
import SettingPreference from "./components/SettingPreference/SettingPreference";
import SettingTime from "./components/SettingTime/SettingTime";
import SettingTheme from "./components/SettingTheme/SettingTheme";
import SettingSaveButton from "./components/SettingSaveButton";

export default function SettingsPreview() {
  return (
    <div className="flex flex-col w-full min-w-0 pt-6 px-4 sm:px-8 lg:px-12 pb-10 bg-cu-page text-cu-text">
      <div className="font-sans font-semibold mb-7 text-cu-text text-xl sm:text-2xl">
        My Settings
      </div>
      <SettingProfile />
      <SettingAuth />
      <SettingTheme />
      <SettingLanguage />
      <SettingTime />
      <SettingPreference />
      <SettingDangerZone />
      <SettingSaveButton />
    </div>
  );
}
