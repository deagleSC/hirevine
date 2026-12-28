import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Foundations/Colour", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const CORE = ["background", "card", "popover", "primary", "secondary", "muted", "accent", "destructive", "border", "sidebar"];
const PAIRS = ["success", "warning", "info", "violet", "danger", "attention", "teal", "rose"];
const CHARTS = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"];

function Swatch({ name, fg }: { name: string; fg?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div
        className="flex h-16 items-end rounded-lg p-2 text-xs font-medium shadow-card"
        style={{ background: `var(--${name})`, color: fg ? `var(--${fg})` : undefined }}
      >
        {fg ? "Aa" : null}
      </div>
      <code className="text-xs">--{name}</code>
    </div>
  );
}

const DEPTH = [
  { name: "raised-sm", className: "bg-card shadow-raised-sm", use: "Buttons, chips" },
  { name: "raised", className: "bg-card shadow-raised", use: "Panels, cards" },
  { name: "raised-lg", className: "bg-popover shadow-raised-lg", use: "Menus, what the pointer is on" },
  { name: "well", className: "bg-muted shadow-well", use: "Fields, tracks, empty places" },
  { name: "pressed", className: "bg-muted shadow-pressed", use: "Chosen, or held down" },
  { name: "key", className: "bg-primary text-primary-foreground shadow-key", use: "The main button" },
];

/** What sits on the page is raised; what holds something is a well; what is chosen is pressed in. */
export const Depth: Story = {
  render: () => (
    <div className="grid grid-cols-2 gap-8 p-6 md:grid-cols-3">
      {DEPTH.map((d) => (
        <div key={d.name} className={`flex h-28 flex-col justify-end rounded-xl p-4 ${d.className}`}>
          <code className="text-xs">shadow-{d.name}</code>
          <span className="text-sm">{d.use}</span>
        </div>
      ))}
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
