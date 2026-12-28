import "@xyflow/react/dist/style.css";

import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type ColorMode,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { Flag, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@hirevine/ui/components/resizable";
import { Spinner } from "@hirevine/ui/components/spinner";
import { motionDuration } from "@hirevine/ui/lib/motion";
import { cn } from "@hirevine/ui/lib/utils";

/** One stage of a hiring pipeline as the canvas shows it. */
export type PipelineStage = {
  id: string;
  title: string;
  description?: string;
  /** Short facts shown on the node, such as "Threshold 60". */
  details?: string[];
  icon?: LucideIcon;
  /** The AI changed this stage and the change is not applied or discarded yet. */
  changed?: boolean;
  /** Pointed at from somewhere else, such as a change in the chat. */
  highlighted?: boolean;
};

export type PipelineCanvasProps = {
  stages: PipelineStage[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** The selected stage's config, shown below or beside the canvas (see layout) while a stage is selected. */
  children?: ReactNode;
  /** Branch labels under the last stage. */
  branches?: [string, string];
  className?: string;
  /** Where the selected stage's config opens: below the canvas (vertical) or beside it (horizontal). */
  layout?: "vertical" | "horizontal";
  /** Draw the stages one after another as the canvas appears: a pipeline that was just drafted. */
  drawIn?: boolean;
};

type StageData = PipelineStage & { drawIn?: number; settled: boolean; selected: boolean; onSelect?: (id: string) => void };
type EndData = { label: string; tone: "start" | "pass" | "fail" };

const NODE_WIDTH = 264;
const STEP_Y = 176;
const GAP_X = 56;
const ROW_Y = 260;

function StageNode({ data }: NodeProps<Node<StageData, "stage">>) {
  const Icon = data.icon;
  // Added to a pipeline that was already on screen.
  const [added] = useState(data.settled);
  return (
    <>
      <Handle id="top" type="target" position={Position.Top} isConnectable={false} className="opacity-0" />
      <Handle id="left" type="target" position={Position.Left} isConnectable={false} className="opacity-0" />
      <Card
        className={cn(
          "relative w-[264px] gap-2 py-4 shadow-raised-sm transition-shadow focus-within:ring-2 focus-within:ring-ring/60",
          data.selected && "ring-2 ring-ring",
          data.highlighted && "ring-2 ring-violet-foreground",
          data.drawIn !== undefined && "motion-full:animate-in motion-full:fade-in motion-full:slide-in-from-top-4 motion-full:fill-mode-backwards motion-full:duration-(--motion-slow)",
          added && "motion-change",
        )}
        style={data.drawIn !== undefined ? { animationDelay: `${data.drawIn * 140}ms` } : undefined}
      >
        <CardHeader className="px-4">
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              {Icon ? <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
              <button
                type="button"
                className="nodrag text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                aria-pressed={data.selected}
              >
                {data.title}
              </button>
            </CardTitle>
            {data.changed ? <Badge variant="violet">Adjusted</Badge> : null}
          </div>
          {data.description ? <CardDescription className="text-xs">{data.description}</CardDescription> : null}
        </CardHeader>
        {data.details?.length ? (
          <CardContent className="px-4">
            <ul className="flex flex-wrap gap-1.5">
              {data.details.map((d) => (
                <li key={d} className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                  {d}
                </li>
              ))}
            </ul>
          </CardContent>
        ) : null}
      </Card>
      <Handle id="bottom" type="source" position={Position.Bottom} isConnectable={false} className="opacity-0" />
      <Handle id="right" type="source" position={Position.Right} isConnectable={false} className="opacity-0" />
    </>
  );
}

function EndNode({ data }: NodeProps<Node<EndData, "end">>) {
  return (
    <>
      {data.tone !== "start" ? (
        <Handle type="target" position={Position.Top} isConnectable={false} className="opacity-0" />
      ) : null}
      <div
        className={cn(
          "flex w-[200px] items-center justify-center gap-2 rounded-full border px-3 py-2 text-xs font-medium",
          data.tone === "pass" && "border-success-foreground/60",
          data.tone === "fail" && "border-border text-muted-foreground",
        )}
      >
        {data.tone === "start" ? <Flag className="size-3.5" aria-hidden /> : null}
        {data.label}
      </div>
      {data.tone === "start" ? (
        <Handle type="source" position={Position.Bottom} isConnectable={false} className="opacity-0" />
      ) : null}
    </>
  );
}

const NODE_TYPES = { stage: StageNode, end: EndNode };

/** Follows the `dark` class on <html>, which the theme provider (and Storybook) set. */
function useColorMode(): ColorMode {
  const read = () =>
    typeof document !== "undefined" && document.documentElement.classList.contains("dark") ? "dark" : "light";
  const [mode, setMode] = useState<ColorMode>(read);
  useEffect(() => {
    const obs = new MutationObserver(() => setMode(read()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return mode;
}

/** Lays the stages out left to right, wrapping to a new row when `columns` are used; one column is the vertical
 *  layout phones get. "Applications open" sits above the first stage, the two outcomes below the last. */
function layout(stages: PipelineStage[], selectedId: string | null | undefined, branches: [string, string],
                columns: number, onSelect?: (id: string) => void, drawIn = false, settled = false) {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const cols = Math.max(1, Math.min(columns, stages.length || 1));
  const rowY = cols === 1 ? STEP_Y : ROW_Y;
  const at = (i: number) => ({ x: (i % cols) * (NODE_WIDTH + GAP_X), y: 72 + Math.floor(i / cols) * rowY });
  nodes.push({ id: "__start", type: "end", position: { x: (NODE_WIDTH - 200) / 2, y: 0 },
               data: { label: "Applications open", tone: "start" }, selectable: false });
  let prev = "__start";
  stages.forEach((s, i) => {
    nodes.push({ id: s.id, type: "stage", position: at(i), data: { ...s, selected: s.id === selectedId, onSelect, settled, drawIn: drawIn ? i : undefined },
                 selectable: false });
    const sameRow = i > 0 && i % cols !== 0;
    edges.push({ id: `${prev}-${s.id}`, source: prev, target: s.id, type: "smoothstep",
                 ...(sameRow ? { sourceHandle: "right", targetHandle: "left" }
                     : i > 0 ? { sourceHandle: "bottom", targetHandle: "top" } : { targetHandle: "top" }) });
    prev = s.id;
  });
  const last = at(Math.max(0, stages.length - 1));
  const y = last.y + (cols === 1 ? STEP_Y : ROW_Y - 40);
  const [pass, fail] = branches;
  nodes.push({ id: "__pass", type: "end", position: { x: last.x - 120, y }, data: { label: pass, tone: "pass" },
               selectable: false });
  nodes.push({ id: "__fail", type: "end", position: { x: last.x + NODE_WIDTH - 80, y },
               data: { label: fail, tone: "fail" }, selectable: false });
  edges.push({ id: `${prev}-pass`, source: prev, sourceHandle: "bottom", target: "__pass", type: "smoothstep",
               label: "Shortlisted" });
  edges.push({ id: `${prev}-fail`, source: prev, sourceHandle: "bottom", target: "__fail", type: "smoothstep",
               label: "Not selected" });
  return { nodes, edges };
}

/** How many stage cards fit side by side in the canvas, measured as it resizes. */
function useColumns(ref: React.RefObject<HTMLElement | null>) {
  const [columns, setColumns] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new ResizeObserver(([entry]) => {
      const w = entry?.contentRect.width ?? 0;
      // Below 640px (phones, narrow panes) the pipeline stays one card per row.
      setColumns(w < 640 ? 1 : Math.max(1, Math.floor((w - 48 + GAP_X) / (NODE_WIDTH + GAP_X))));
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [ref]);
  return columns;
}

function Canvas({ stages, selectedId, onSelect, branches, columns, drawIn, overview }: Required<Pick<PipelineCanvasProps, "stages" | "branches">> &
  Pick<PipelineCanvasProps, "selectedId" | "onSelect" | "drawIn"> & { columns: number; overview: boolean }) {
  const colorMode = useColorMode();
  const flow = useReactFlow();
  // Nothing travels while the canvas finds its first size.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(true), 600);
    return () => window.clearTimeout(t);
  }, []);
  const { nodes, edges } = useMemo(
    () => layout(stages, selectedId, branches, columns,
                 onSelect ? (id) => onSelect(id === selectedId ? null : id) : undefined, drawIn, settled),
    [stages, selectedId, branches, columns, onSelect, drawIn, settled],
  );

  // Centre the selected stage; fit the whole pipeline when nothing is selected.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const duration = motionDuration("stage");
      const node = selectedId ? flow.getNode(selectedId) : undefined;
      if (node) void flow.setCenter(node.position.x + NODE_WIDTH / 2, node.position.y + 60, { zoom: 0.9, duration });
      else void flow.fitView({ padding: 0.15, duration });
    }, 300);
    return () => window.clearTimeout(t);
  }, [selectedId, flow, stages.length, columns]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={NODE_TYPES}
      forceColorMode={colorMode}
      fitView
      fitViewOptions={{ padding: 0.15 }}
      minZoom={0.3}
      maxZoom={1.5}
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      elementsSelectable={false}
      // The click (or Enter on the stage's button) bubbles to the node; a handler also gives nodes pointer events.
      onNodeClick={(_, node) => {
        if (node.type === "stage") (node.data as StageData).onSelect?.(node.id);
      }}
      onPaneClick={() => onSelect?.(null)}
      data-motion-stages={settled ? "on" : undefined}
      proOptions={{ hideAttribution: false }}
      className="bg-transparent"
    >
      <Background gap={20} size={1} />
      <Controls showInteractive={false} />
      {overview ? <MiniMap pannable zoomable ariaLabel="Pipeline overview" /> : null}
    </ReactFlow>
  );
}

/** The pipeline editor: a React Flow canvas of stage cards, left to right and wrapping when there is room, one
 *  per row when narrow. Selecting a stage centres it and opens its config (the children) below; drag the border
 *  between them to give either more room. */
export function PipelineCanvas({
  stages,
  selectedId,
  onSelect,
  children,
  branches = ["Shortlist message", "Not-selected message"],
  className,
  layout = "vertical",
  drawIn = false,
}: PipelineCanvasProps) {
  const open = !!selectedId && !!children;
  const ref = useRef<HTMLElement>(null);
  const columns = useColumns(ref);
  return (
    <div className={cn("flex h-full min-h-0 flex-col", className)}>
      <ResizablePanelGroup direction={layout} autoSaveId={`hirevine-pipeline-canvas-${layout}`}>
        <ResizablePanel id="canvas" order={1} defaultSize={open ? 50 : 100} minSize={20}>
          <section ref={ref} aria-label="Pipeline canvas" className="h-full min-h-0">
            <ReactFlowProvider>
              <Canvas stages={stages} selectedId={selectedId} onSelect={onSelect} branches={branches} columns={columns} drawIn={drawIn}
                      // Shown on its own, the canvas fits the whole pipeline.
                      overview={layout === "vertical"} />
            </ReactFlowProvider>
          </section>
        </ResizablePanel>
        {open ? (
          <>
            <ResizableHandle withHandle aria-label="Resize the stage settings" />
            <ResizablePanel id="config" order={2} defaultSize={50} minSize={20}>
              <div className="motion-panel flex h-full min-h-0 flex-col">{children}</div>
            </ResizablePanel>
          </>
        ) : null}
      </ResizablePanelGroup>
    </div>
  );
}

export type PipelineStageConfigProps = {
  title: string;
  description?: string;
  children: ReactNode;
  onApply: () => void;
  onDiscard: () => void;
  /** Shown instead of Discard when the stage can be removed and nothing is edited yet. */
  onRemove?: () => void;
  dirty?: boolean;
  applying?: boolean;
  applyDisabled?: boolean;
  /** Shown above the footer, such as a validation or conflict message. */
  notice?: ReactNode;
  /** Show the settings without letting them change (a pipeline candidates are already in). */
  readOnly?: boolean;
};

/** A stage's config in the canvas's bottom half: fields scroll, the footer stays pinned. */
export function PipelineStageConfig({
  title,
  description,
  children,
  onApply,
  onDiscard,
  onRemove,
  dirty = false,
  applying = false,
  applyDisabled = false,
  notice,
  readOnly = false,
}: PipelineStageConfigProps) {
  return (
    <form
      aria-label={`${title} settings`}
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        onApply();
      }}
    >
      <div className="border-b px-4 py-3">
        <h3 className="font-heading text-base font-semibold">{title}</h3>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {readOnly ? (
          <fieldset disabled className="contents">
            {children}
          </fieldset>
        ) : (
          children
        )}
      </div>
      {notice ? <div className="px-4 pb-2">{notice}</div> : null}
      {readOnly ? (
        <div className="flex items-center justify-end gap-2 border-t px-4 py-3">
          <Button type="button" variant="outline" onClick={onDiscard}>
            Close
          </Button>
        </div>
      ) : (
      <div className="flex items-center justify-end gap-2 border-t px-4 py-3">
        {onRemove && !dirty ? (
          <Button type="button" variant="ghost" className="mr-auto text-destructive" onClick={onRemove}>
            Remove stage
          </Button>
        ) : (
          <Button type="button" variant="ghost" className="mr-auto" onClick={onDiscard}>
            Discard
          </Button>
        )}
        <Button type="submit" disabled={applyDisabled || applying || !dirty}>
          {applying ? <Spinner /> : null} Apply
        </Button>
      </div>
      )}
    </form>
  );
}
