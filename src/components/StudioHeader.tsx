import React from "react";

export type StudioStep = "import" | "upload" | "lyrics" | "visual" | "trim" | "docs";
export type ExportResolution = "480p" | "720p";

interface StudioHeaderProps {
  activeStep: StudioStep;
  onSelectStep: (step: StudioStep) => void;
  onExportVideo: () => void;
  exportResolution: ExportResolution;
  onExportResolutionChange: (res: ExportResolution) => void;
  hasAudio: boolean;
  isExporting: boolean;
  isTrimmed: boolean;
}

const NAV_ITEMS: Array<{ id: StudioStep; label: string }> = [
  { id: "import", label: "Import" },
  { id: "upload", label: "Upload Audio" },
  { id: "lyrics", label: "Editor Lirik" },
  { id: "visual", label: "Gaya Visual" },
  { id: "trim", label: "Potong Video" },
  { id: "docs", label: "Dokumentasi" },
];

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  activeStep,
  onSelectStep,
  onExportVideo,
  exportResolution,
  onExportResolutionChange,
  hasAudio,
  isExporting,
  isTrimmed,
}) => {
  return (
    <header className="border-b border-white/[0.08] bg-[#0B0D12]/95 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text brand wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectStep("upload");
          }}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Audiopot
        </a>

        {/* Zone 2: Concise single-line workflow & docs navigation links */}
        <nav className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium">
          {NAV_ITEMS.map((item) => {
            const isActive = activeStep === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectStep(item.id)}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? "text-white underline underline-offset-8 decoration-blue-500 decoration-2"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: MP4 resolution selector + primary export action */}
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Resolusi ekspor MP4"
            value={exportResolution}
            onChange={(e) => onExportResolutionChange(e.target.value as ExportResolution)}
            disabled={isExporting}
            className="h-9 px-2.5 rounded-lg bg-[#12151E] border border-white/15 text-xs font-medium text-slate-200 focus:outline-none focus:border-blue-500 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <option value="480p">MP4 480p</option>
            <option value="720p">MP4 720p</option>
          </select>
          <button
            type="button"
            onClick={onExportVideo}
            disabled={!hasAudio || isExporting}
            className="h-9 px-4 text-xs sm:text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {isExporting
              ? "Merekam..."
              : isTrimmed
              ? "Ekspor Potongan"
              : "Ekspor Video"}
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <div className="md:hidden border-t border-white/[0.06] px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
        {NAV_ITEMS.map((item) => {
          const isActive = activeStep === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectStep(item.id)}
              className={`whitespace-nowrap shrink-0 cursor-pointer ${
                isActive ? "text-blue-400 font-semibold" : "text-slate-400"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
