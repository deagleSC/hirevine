import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Foundations/Colour", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const CORE = ["background", "card", "popover", "primary", "secondary", "muted", "accent", "destructive", "border", "sidebar"];
const PAIRS = ["success", "warning", "info", "danger", "teal", "rose"];
const CHARTS = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"];

function Swatch({ name, fg }: { name: string; fg?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div
        className={`flex h-16 items-end rounded-lg p-2 text-xs font-medium shadow-card ${name === "primary" ? "bg-primary" : ""}`}
        style={{ background: `var(--${name})`, color: fg ? `var(--${fg})` : undefined }}
      >
        {fg ? "Aa" : null}
      </div>
      <code className="text-xs">--{name}</code>
    </div>
  );
}

const NOTES = ["info", "warning", "success", "destructive", "ai"];

/** Notes sit on a solid colour with an edge a little stronger. The gradient belongs to AI and nothing else. */
export const NotesAndAi: Story = {
  name: "Notes and AI",
  render: () => (
    <div className="flex max-w-3xl flex-col gap-6 p-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        {NOTES.map((n) => (
          <div key={n} className="flex h-20 items-end rounded-lg border p-3 text-sm" style={{ background: `var(--note-${n})`, borderColor: `var(--note-${n}-border)` }}>
            {n}
          </div>
        ))}
      </div>
      <div className="flex h-20 items-end rounded-lg bg-ai-deep p-3 text-sm text-ai-foreground">bg-ai-deep, under white text</div>
      <div className="flex h-20 items-end rounded-lg ai-edge p-3 text-sm">ai-edge, for badges and marks</div>
    </div>
  ),
};

export const Tokens: Story = {
  render: () => (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-xl font-semibold">Core</h2>
        <div className="grid grid-cols-3 gap-4 md:grid-cols-5">
          {CORE.map((n) => (
            <Swatch key={n} name={n} fg={["primary", "secondary"].includes(n) ? `${n}-foreground` : n === "destructive" ? undefined : "foreground"} />
          ))}
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-xl font-semibold">Status and categories</h2>
        <p className="text-sm text-muted-foreground">Text always sits in the -foreground token on its own background.</p>
        <div className="grid grid-cols-3 gap-4 md:grid-cols-6">
          {PAIRS.map((n) => (
            <Swatch key={n} name={n} fg={`${n}-foreground`} />
          ))}
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-xl font-semibold">Charts</h2>
        <div className="grid grid-cols-5 gap-4">
          {CHARTS.map((n) => (
            <Swatch key={n} name={n} />
          ))}
        </div>
      </section>
    </div>
  ),
};
