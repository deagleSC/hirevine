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
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Spinner } from "@hirevine/ui/components/spinner";
import { cn } from "@hirevine/ui/lib/utils";

/** One stage of a hiring pipeline as the canvas shows it. */
export type PipelineStage = {
  id: string;
  title: string;
  description?: string;
  /** Short facts shown on the node, such as "Pass mark 60". */
  details?: string[];
  icon?: LucideIcon;
  /** The AI changed this stage and the change is not applied or discarded yet. */
  changed?: boolean;
};

export type PipelineCanvasProps = {
  stages: PipelineStage[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** The selected stage's config, shown in the bottom half while a stage is selected. */
  children?: ReactNode;
  /** Branch labels under the last stage. */
  branches?: [string, string];
  className?: string;
};

type StageData = PipelineStage & { selected: boolean; onSelect?: (id: string) => void };
type EndData = { label: string; tone: "start" | "pass" | "fail" };

const NODE_WIDTH = 264;
const STEP_Y = 176;

function StageNode({ data }: NodeProps<Node<StageData, "stage">>) {
  const Icon = data.icon;
  return (
    <>
      <Handle type="target" position={Position.Top} isConnectable={false} className="opacity-0" />
      <Card
        className={cn(
          "relative w-[264px] gap-2 py-4 shadow-sm transition-shadow focus-within:ring-2 focus-within:ring-ring/60",
          data.selected && "ring-2 ring-ring",
        )}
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
            {data.changed ? <Badge variant="violet">Changed</Badge> : null}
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
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="opacity-0" />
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

function layout(stages: PipelineStage[], selectedId: string | null | undefined, branches: [string, string],
                onSelect?: (id: string) => void) {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const x = 0;
  nodes.push({ id: "__start", type: "end", position: { x: x + (NODE_WIDTH - 200) / 2, y: 0 },
               data: { label: "Applications open", tone: "start" }, selectable: false });
  let prev = "__start";
  stages.forEach((s, i) => {
    nodes.push({ id: s.id, type: "stage", position: { x, y: 72 + i * STEP_Y },
                 data: { ...s, selected: s.id === selectedId, onSelect }, selectable: false });
    edges.push({ id: `${prev}-${s.id}`, source: prev, target: s.id, type: "smoothstep" });
    prev = s.id;
  });
  const y = 72 + stages.length * STEP_Y;
  const [pass, fail] = branches;
  nodes.push({ id: "__pass", type: "end", position: { x: x - 120, y }, data: { label: pass, tone: "pass" },
               selectable: false });
  nodes.push({ id: "__fail", type: "end", position: { x: x + NODE_WIDTH - 80, y }, data: { label: fail, tone: "fail" },
               selectable: false });
  edges.push({ id: `${prev}-pass`, source: prev, target: "__pass", type: "smoothstep", label: "Shortlisted" });
  edges.push({ id: `${prev}-fail`, source: prev, target: "__fail", type: "smoothstep", label: "Not selected" });
  return { nodes, edges };
}

function Canvas({ stages, selectedId, onSelect, branches }: Required<Pick<PipelineCanvasProps, "stages" | "branches">> &
  Pick<PipelineCanvasProps, "selectedId" | "onSelect">) {
  const colorMode = useColorMode();
  const flow = useReactFlow();
  const { nodes, edges } = useMemo(
    () => layout(stages, selectedId, branches, onSelect ? (id) => onSelect(id === selectedId ? null : id) : undefined),
    [stages, selectedId, branches, onSelect],
  );

  // Centre the selected stage; fit the whole pipeline when nothing is selected.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const node = selectedId ? flow.getNode(selectedId) : undefined;
      if (node) void flow.setCenter(node.position.x + NODE_WIDTH / 2, node.position.y + 60, { zoom: 0.9, duration: 250 });
      else void flow.fitView({ padding: 0.15, duration: 250 });
    }, 300);
    return () => window.clearTimeout(t);
  }, [selectedId, flow, stages.length]);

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
      proOptions={{ hideAttribution: false }}
      className="bg-transparent"
    >
      <Background gap={20} size={1} />
      <Controls showInteractive={false} />
      <MiniMap pannable zoomable ariaLabel="Pipeline overview" />
    </ReactFlow>
  );
}

/** The pipeline editor: a vertical React Flow canvas of stage cards. Selecting a stage centres it and
 *  opens its config (the children) in the bottom half; the canvas keeps the top half. */
export function PipelineCanvas({
  stages,
  selectedId,
  onSelect,
  children,
  branches = ["Shortlist message", "Not-selected message"],
  className,
}: PipelineCanvasProps) {
  const open = !!selectedId && !!children;
  return (
    <div className={cn("flex h-full min-h-0 flex-col", className)}>
      <section aria-label="Pipeline canvas" className={cn("min-h-0 transition-[flex-basis]", open ? "basis-1/2" : "flex-1")}>
        <ReactFlowProvider>
          <Canvas stages={stages} selectedId={selectedId} onSelect={onSelect} branches={branches} />
        </ReactFlowProvider>
      </section>
      {open ? <div className="flex min-h-0 basis-1/2 flex-col border-t">{children}</div> : null}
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
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
      {notice ? <div className="px-4 pb-2">{notice}</div> : null}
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
    </form>
  );
}
