import { PRESET_ENTRIES } from "@/data/presets";
import { ZhiVerifyWorkbench } from "@/components/ZhiVerifyWorkbench";

export default function HomePage() {
  return <ZhiVerifyWorkbench presets={PRESET_ENTRIES} />;
}
