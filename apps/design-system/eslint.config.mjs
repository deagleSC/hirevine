import { config } from "@hirevine/config/eslint";

export default [...config(), { ignores: ["storybook-static/**", "!.storybook"] }];
