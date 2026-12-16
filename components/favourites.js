"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getData, useAuth } from "@/components/client";
import { useToast } from "@/components/ui";

// Shortlist state shared by landing, browse and detail. Optimistic, with an
// idempotent POST/DELETE pair from the API contract.
export function useFavourites() {
  const { user } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [ids, setIds] = useState(() => new Set());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!user) {
      setIds(new Set());
      setReady(true);
      return () => {
        alive = false;
      };
    }
    setReady(false);
    getData("/api/favourites").then(({ data }) => {
      if (!alive) return;
      setIds(new Set((data?.listings || []).map((l) => l.id)));
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [user]);

  const toggleSave = useCallback(
    async (listing) => {
      const id = typeof listing === "string" ? listing : listing?.id;
      if (!id) return;
      if (!user) {
        toast("Log in to save homes to your shortlist.", "info");
        router.push("/login");
        return;
      }
      const has = ids.has(id);
      setIds((prev) => {
        const next = new Set(prev);
        if (has) next.delete(id);
        else next.add(id);
        return next;
      });
      const r = has
        ? await api("DELETE", `/api/favourites/${id}`)
        : await api("POST", "/api/favourites", { listingId: id });
      if (r.status >= 400 || r.status === 0) {
        setIds((prev) => {
          const next = new Set(prev);
          if (has) next.add(id);
          else next.delete(id);
          return next;
        });
        toast(r.json?.error || "Could not update your shortlist.", "error");
        return;
      }
      toast(has ? "Removed from your shortlist." : "Saved to your shortlist.", "success");
    },
    [ids, router, toast, user]
  );

  return { savedIds: ids, isSaved: (id) => ids.has(id), toggleSave, ready };
}
