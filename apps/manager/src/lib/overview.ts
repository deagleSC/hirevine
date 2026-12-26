import { useQuery } from "@tanstack/react-query";

import { unwrapList } from "@hirevine/web-core";

import { api } from "../api";

/** Every listing with applicants and who is waiting on the team there. */
export function useOverview() {
  return useQuery({
    queryKey: ["overview"],
    queryFn: () => unwrapList(api.GET("/v1/application/overview")),
  });
}
