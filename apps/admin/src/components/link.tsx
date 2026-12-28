import { Link as RouterLink } from "@tanstack/react-router";

import type { LinkComponent } from "@hirevine/ui/blocks/app-shell";

/** The router's link, from a plain address with an optional query or #part. */
export const AppLink: LinkComponent = ({ href, children, ...rest }) => {
  const [address = "", hash] = href.split("#", 2);
  const [to, query] = address.split("?", 2);
  const search = query ? Object.fromEntries(new URLSearchParams(query)) : undefined;
  return (
    <RouterLink to={to} search={search as never} hash={hash} {...rest}>
      {children}
    </RouterLink>
  );
};
