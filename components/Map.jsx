"use client";

import { useEffect, useRef } from "react";
import { money } from "@/components/client";

// Leaflet map with quiet price pins. Loaded lazily so the browse page stays
// light until the caller actually flips to map view.
export default function Map({ points = [], height = 520, selectedId = null, onSelect = null, className = "" }) {
  const elRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const runRef = useRef(0);

  useEffect(() => {
    const myRun = ++runRef.current;
    let disposed = false;
    if (!elRef.current || typeof window === "undefined") return;

    (async () => {
      const L = (await import("leaflet")).default;
      await import("leaflet/dist/leaflet.css");
      if (disposed || myRun !== runRef.current || !elRef.current || mapRef.current) return;

      const map = L.map(elRef.current, { zoomControl: true, scrollWheelZoom: true, fadeAnimation: false }).setView(
        [-33.873, 151.207],
        11,
        { animate: false }
      );
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 18,
      }).addTo(map);
      mapRef.current = map;

      const bounds = [];
      markersRef.current = points
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
        .map((p) => {
          const raw = p.price ?? p.rentPerWeek ?? 0;
          const price = raw > 0 ? money(raw) : "Enquire";
          const active = selectedId && p.id === selectedId;
          const icon = L.divIcon({
            className: "",
            html: `<div class="rh-pin${active ? " rh-pin-active" : ""}">${price}</div>`,
            iconSize: [64, 30],
            iconAnchor: [32, 30],
          });
          const marker = L.marker([p.lat, p.lng], { icon, title: p.label || "" }).addTo(map);
          if (onSelect) marker.on("click", () => onSelect(p.id));
          if (p.label) marker.bindTooltip(p.label, { direction: "top", offset: [0, -26] });
          bounds.push([p.lat, p.lng]);
          return marker;
        });

      try {
        if (bounds.length === 1) map.setView(bounds[0], 13, { animate: false });
        else if (bounds.length > 1) map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14, animate: false });
        map.invalidateSize(false);
      } catch {
        /* the map was torn down while the tiles were loading */
      }
    })().catch(() => {
      /* Leaflet failed to load; the surrounding UI still works */
    });

    return () => {
      disposed = true;
      runRef.current += 1;
      markersRef.current = [];
      const map = mapRef.current;
      mapRef.current = null;
      if (map) {
        try {
          map.off();
          map.remove();
        } catch {
          /* already gone */
        }
      }
    };
    // Rebuild when the result set changes; selection is reflected by rebuilding
    // the pins, which is cheap at 60 results.
  }, [points, selectedId, onSelect]);

  return (
    <div className={`relative overflow-hidden rounded-card border border-line bg-mist-2 ${className}`} style={{ height }}>
      <div ref={elRef} className="z-0 h-full w-full" aria-label="Map of rental listings" role="application" />
      <style jsx global>{`
        .rh-pin {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          height: 30px;
          min-width: 52px;
          padding: 0 9px;
          border-radius: 999px;
          background: #ffffff;
          color: #0b0b0c;
          font: 700 12px/1 Inter, system-ui, sans-serif;
          border: 1px solid #0b0b0c;
          box-shadow: 0 2px 6px rgba(11, 11, 12, 0.18);
          white-space: nowrap;
        }
        .rh-pin-active {
          background: #f52874;
          border-color: #f52874;
          color: #fff;
        }
        .leaflet-container {
          font-family: Inter, system-ui, sans-serif;
          background: #efede8;
        }
        .leaflet-control-attribution {
          font-size: 10px;
        }
      `}</style>
    </div>
  );
}
