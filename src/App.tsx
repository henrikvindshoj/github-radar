import { useCallback, useEffect, useState } from "react";
import { Header, type RadarView } from "./components/Header";
import { Dashboard } from "./components/Dashboard";
import { Pipelines } from "./components/Pipelines";
import { FilterBar } from "./components/FilterBar";
import { PipelineFilterBar } from "./components/PipelineFilterBar";
import { TokenGate } from "./components/TokenGate";
import { ConfigEditor } from "./components/ConfigEditor";
import { useToken, useViewer } from "./lib/token";
import { useIgnoredPrCleanup } from "./hooks/useIgnoredPrCleanup";
import { useIgnoredPrs } from "./lib/ignoredPrs";
import { defaultFilters, type Filters } from "./lib/filters";
import {
  defaultPipelineFilters,
  type PipelineFilters,
} from "./lib/pipelineFilters";
import {
  FILTERS_STORAGE_KEY,
  PIPELINE_FILTERS_STORAGE_KEY,
  readFilterPreferences,
  writeFilterPreferences,
} from "./lib/filterPreferences";
import {
  VIEW_PREFERENCES_STORAGE_KEY,
  defaultViewPreferences,
  type ViewPreferences,
} from "./lib/viewPreferences";

export function App() {
  const token = useToken();
  const viewer = useViewer();
  const [view, setView] = useState<RadarView>("prs");
  const [filters, setFilters] = useState<Filters>(() =>
    readFilterPreferences(FILTERS_STORAGE_KEY, defaultFilters),
  );
  const [pipelineFilters, setPipelineFilters] = useState<PipelineFilters>(
    () =>
      readFilterPreferences(PIPELINE_FILTERS_STORAGE_KEY, defaultPipelineFilters),
  );
  const [viewPreferences, setViewPreferences] = useState<ViewPreferences>(() =>
    readFilterPreferences(VIEW_PREFERENCES_STORAGE_KEY, defaultViewPreferences),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [summary, setSummary] = useState({ isFetching: false, lastUpdated: 0 });
  const [refreshSignal, setRefreshSignal] = useState(0);

  useIgnoredPrCleanup();
  const { ignored } = useIgnoredPrs();

  useEffect(() => {
    writeFilterPreferences(FILTERS_STORAGE_KEY, filters);
  }, [filters]);
  useEffect(() => {
    writeFilterPreferences(PIPELINE_FILTERS_STORAGE_KEY, pipelineFilters);
  }, [pipelineFilters]);
  useEffect(() => {
    writeFilterPreferences(VIEW_PREFERENCES_STORAGE_KEY, viewPreferences);
  }, [viewPreferences]);

  const handleSummary = useCallback(
    (s: { isFetching: boolean; lastUpdated: number }) => {
      setSummary((prev) =>
        prev.isFetching === s.isFetching && prev.lastUpdated === s.lastUpdated
          ? prev
          : s,
      );
    },
    [],
  );

  const handleRefresh = () => setRefreshSignal((n) => n + 1);

  const showFirstRunGate = !token;
  const showSettingsGate = settingsOpen;
  const compact = viewPreferences.compact;
  // Compact mode parks the header and filters off-screen; a strip at the top
  // edge (or keyboard focus inside them) slides them back in.
  const chromeHidden = compact && view === "prs";

  const chrome = (
    <>
      <Header
        view={view}
        onViewChange={setView}
        viewer={viewer}
        isFetching={summary.isFetching}
        lastUpdated={summary.lastUpdated}
        onRefresh={handleRefresh}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenConfig={() => setConfigOpen(true)}
        compact={compact}
        onToggleCompact={() =>
          setViewPreferences((prev) => ({ ...prev, compact: !prev.compact }))
        }
      />
      <div
        className={
          chromeHidden
            ? "border-b border-slate-200 bg-white/90 px-4 py-2 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90"
            : "mx-auto w-full px-4 pt-6"
        }
      >
        {view === "prs" ? (
          <FilterBar
            filters={filters}
            onChange={setFilters}
            viewerKnown={Boolean(viewer)}
            ignoredCount={ignored.size}
          />
        ) : (
          <PipelineFilterBar
            filters={pipelineFilters}
            onChange={setPipelineFilters}
            viewerKnown={Boolean(viewer)}
          />
        )}
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col">
      {chromeHidden ? (
        <div className="group fixed inset-x-0 top-0 z-20">
          <div className="absolute inset-x-0 top-0 -translate-y-full transition-transform duration-200 ease-out group-hover:translate-y-0 group-focus-within:translate-y-0 motion-reduce:transition-none">
            {chrome}
          </div>
          <div className="h-2 w-full" aria-hidden />
        </div>
      ) : (
        chrome
      )}

      <main
        className={
          "mx-auto w-full flex-1 px-4 " + (chromeHidden ? "pt-3 pb-6" : "py-6")
        }
      >
        {token ? (
          view === "prs" ? (
            <Dashboard
              filters={filters}
              compact={compact}
              viewer={viewer}
              onSummaryChange={handleSummary}
              refreshSignal={refreshSignal}
            />
          ) : (
            <Pipelines
              filters={pipelineFilters}
              viewer={viewer}
              onSummaryChange={handleSummary}
              refreshSignal={refreshSignal}
            />
          )
        ) : (
          <div className="text-center py-20 text-sm text-slate-500 dark:text-slate-400">
            Connect a GitHub personal access token to load{" "}
            {view === "prs" ? "pull requests" : "pipelines"}.
          </div>
        )}
      </main>

      {showFirstRunGate && <TokenGate mode="first-run" />}
      {showSettingsGate && token && (
        <TokenGate
          mode="settings"
          initialToken={token}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {configOpen && <ConfigEditor onClose={() => setConfigOpen(false)} />}
    </div>
  );
}
