import { useQuery } from "@tanstack/react-query";

import { api } from "../api";
import { unwrap } from "./http";

/** Every listing with applicants and who is waiting on the team there. */
export function useOverview() {
  return useQuery({
    queryKey: ["overview"],
    queryFn: () => unwrap(api.GET("/v1/application/overview")),
  });
}
