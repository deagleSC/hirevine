export declare const THEME_COLOR: { dark: string; light: string };
export declare const THEME_SCRIPT: string;
export declare function themeBeforePaint(): {
  name: string;
  transformIndexHtml: () => { tag: string; children: string; injectTo: "head" }[];
};
